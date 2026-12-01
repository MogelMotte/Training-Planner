/**
 * Bluetooth-Verbindung zur ScStw-Zeitmessung – ausschließlich als passiver Beobachter.
 *
 * Es wird nur gelesen und abonniert:
 * - RaceFullState (lesen + Benachrichtigungen)
 * - SystemInfo (einmal lesen, zur Wiedererkennung der Anlage)
 * Die Command- und Settings-Characteristics werden nie angefasst – die Station steuert die
 * Zeitmessung nicht und verändert keine Einstellungen.
 */
import {
	SCSTW_DEVICE_NAME,
	SCSTW_RACE_STATE,
	SCSTW_SERVICE,
	SCSTW_SYSTEM_INFO,
	decodeRaceFullState,
	decodeSystemInfo,
	type RaceSnapshot
} from './scstw.ts';

// Minimale Typen für Web Bluetooth (nicht in den Standard-DOM-Typen enthalten)
interface BtCharacteristic extends EventTarget {
	value?: DataView;
	readValue(): Promise<DataView>;
	startNotifications(): Promise<BtCharacteristic>;
	stopNotifications(): Promise<BtCharacteristic>;
}
interface BtService {
	getCharacteristic(uuid: string): Promise<BtCharacteristic>;
}
interface BtServer {
	connected: boolean;
	connect(): Promise<BtServer>;
	disconnect(): void;
	getPrimaryService(uuid: string): Promise<BtService>;
}
export interface BtDevice extends EventTarget {
	id: string;
	name?: string;
	gatt?: BtServer;
}
interface Bluetooth {
	getAvailability?(): Promise<boolean>;
	requestDevice(opts: {
		filters?: { services?: string[]; namePrefix?: string; name?: string }[];
		optionalServices?: string[];
	}): Promise<BtDevice>;
	getDevices?(): Promise<BtDevice[]>;
}

export function bluetooth(): Bluetooth | null {
	return typeof navigator !== 'undefined' && 'bluetooth' in navigator
		? (navigator as Navigator & { bluetooth: Bluetooth }).bluetooth
		: null;
}

export type TimingStatus = 'getrennt' | 'verbinde' | 'verbunden' | 'neu-verbinden';

export interface TimingInfo {
	/** stabile Kennung der Anlage (für „eine Station pro Zeitmessung“) */
	id: string;
	name: string;
	version: string;
}

export class TimingConnection {
	status: TimingStatus = 'getrennt';
	device: BtDevice | null = null;
	info: TimingInfo | null = null;
	lastError: string | null = null;

	private char: BtCharacteristic | null = null;
	private wanted = false;
	private retry = 0;
	private retryTimer: ReturnType<typeof setTimeout> | null = null;

	constructor(
		private readonly on: {
			snapshot: (s: RaceSnapshot) => void;
			change: () => void;
			/** Verbindung abgerissen (laufende Aufnahme weiß dann: Zustände können fehlen) */
			lost: () => void;
		}
	) {}

	/** Gerät auswählen (Nutzer-Geste nötig) und verbinden */
	async choose() {
		const bt = bluetooth();
		if (!bt) throw new Error('Dieser Browser unterstützt kein Web Bluetooth.');
		const device = await bt.requestDevice({
			filters: [{ services: [SCSTW_SERVICE] }, { namePrefix: SCSTW_DEVICE_NAME }],
			optionalServices: [SCSTW_SERVICE]
		});
		await this.use(device);
	}

	/** Früher erlaubtes Gerät ohne Auswahldialog wieder verbinden (falls der Browser das kann) */
	async restore(deviceId: string | null) {
		const bt = bluetooth();
		if (!deviceId || !bt?.getDevices) return false;
		const device = (await bt.getDevices()).find((d) => d.id === deviceId);
		if (!device) return false;
		await this.use(device);
		return true;
	}

	private async use(device: BtDevice) {
		if (this.device && this.device !== device) this.disconnect();
		this.device = device;
		this.wanted = true;
		device.addEventListener('gattserverdisconnected', this.onGattLost);
		await this.connect();
	}

	private onGattLost = () => {
		this.char = null;
		if (!this.wanted) return;
		this.on.lost();
		this.set('neu-verbinden');
		this.schedule();
	};

	private onValue = (e: Event) => {
		const v = (e.target as BtCharacteristic).value;
		if (!v) return;
		try {
			this.on.snapshot(decodeRaceFullState(v));
		} catch {
			// kaputte Nachricht ignorieren – die nächste kommt bestimmt
		}
	};

	private set(s: TimingStatus) {
		this.status = s;
		this.on.change();
	}

	private schedule() {
		if (this.retryTimer) clearTimeout(this.retryTimer);
		const delay = Math.min(15_000, 1000 * 2 ** Math.min(this.retry, 4));
		this.retry++;
		this.retryTimer = setTimeout(() => void this.connect(), delay);
	}

	private async connect() {
		const gatt = this.device?.gatt;
		if (!gatt || !this.wanted) return;
		this.set(this.retry ? 'neu-verbinden' : 'verbinde');
		try {
			const server = await gatt.connect();
			const service = await server.getPrimaryService(SCSTW_SERVICE);
			// SystemInfo: einmal lesen (optional – ältere Firmware hat es evtl. nicht)
			try {
				const sys = decodeSystemInfo(
					await (await service.getCharacteristic(SCSTW_SYSTEM_INFO)).readValue()
				);
				this.info = {
					id: sys.publicKeyDigests[0] || sys.sha256 || `${sys.name}@${this.device?.id ?? ''}`,
					name: sys.name || this.device?.name || SCSTW_DEVICE_NAME,
					version: sys.version
				};
			} catch {
				this.info = {
					id: `device:${this.device?.id ?? 'unbekannt'}`,
					name: this.device?.name || SCSTW_DEVICE_NAME,
					version: ''
				};
			}
			const char = await service.getCharacteristic(SCSTW_RACE_STATE);
			char.addEventListener('characteristicvaluechanged', this.onValue);
			await char.startNotifications();
			this.char = char;
			// aktuellen Zustand sofort lesen (Benachrichtigungen kommen erst bei Änderungen)
			try {
				this.on.snapshot(decodeRaceFullState(await char.readValue()));
			} catch {
				// egal – die nächste Benachrichtigung kommt
			}
			this.retry = 0;
			this.lastError = null;
			this.set('verbunden');
		} catch (err) {
			this.lastError = err instanceof Error ? err.message : String(err);
			if (this.wanted) {
				this.set('neu-verbinden');
				this.schedule();
			}
		}
	}

	/** Manuell trennen (kein automatisches Wiederverbinden) */
	disconnect() {
		this.wanted = false;
		if (this.retryTimer) clearTimeout(this.retryTimer);
		this.char?.removeEventListener('characteristicvaluechanged', this.onValue);
		this.char = null;
		this.device?.removeEventListener('gattserverdisconnected', this.onGattLost);
		try {
			this.device?.gatt?.disconnect();
		} catch {
			// schon getrennt
		}
		this.retry = 0;
		this.set('getrennt');
	}
}
