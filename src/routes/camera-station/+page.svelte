<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { renderSVG } from 'uqr';
	import {
		Bluetooth,
		BluetoothOff,
		Camera,
		CircleAlert,
		CircleCheck,
		CloudUpload,
		RotateCcw,
		ShieldCheck,
		Square,
		Timer,
		Trash2,
		Users
	} from '@lucide/svelte';
	import { bluetooth, TimingConnection, type TimingStatus } from '#lib/station/ble.ts';
	import {
		enqueue,
		forgetIdentity,
		loadIdentity,
		processItem,
		registerIdentity,
		StationApiError,
		stationCall,
		type StationIdentity,
		type StationStatus,
		type UploadPhase
	} from '#lib/station/client.ts';
	import {
		deleteItem,
		getItem,
		putItem,
		summaries,
		type QueueSummary
	} from '#lib/station/queue.ts';
	import {
		CLIMB_TIMEOUT_MS,
		RaceRecorder,
		type RaceRecording,
		type RecorderCommand
	} from '#lib/station/race.ts';
	import {
		MODE_LABELS,
		isSupportedMode,
		laneName,
		type LaneSnapshot,
		type RaceSnapshot
	} from '#lib/station/scstw.ts';
	import { formatMs, runResultLabel } from '#lib/runs.ts';
	import { formatBytes } from '#lib/video/limits.ts';

	const simulation = page.url.searchParams.get('simulation') === '1';

	// ---------------------------------------------------------------------------------------
	// Zustand
	// ---------------------------------------------------------------------------------------

	let identity = $state<StationIdentity | null>(null);
	let status = $state<StationStatus | null>(null);
	let statusOkAt = $state(0);
	let statusError = $state<string | null>(null);
	let now = $state(Date.now());

	let timingStatus = $state<TimingStatus>('getrennt');
	let timingName = $state<string | null>(null);
	let timingError = $state<string | null>(null);
	let snapshot = $state<RaceSnapshot | null>(null);

	let cameras = $state<MediaDeviceInfo[]>([]);
	let cameraId = $state('');
	let stream = $state<MediaStream | null>(null);
	let cameraError = $state<string | null>(null);
	let videoMeta = $state({ width: 0, height: 0, fps: 0 });
	let previewEl = $state<HTMLVideoElement | null>(null);

	/** Automatisch stoppen nach so vielen Sekunden Kletterzeit (einstellbar) */
	const MAX_STOP_S = CLIMB_TIMEOUT_MS / 1000;
	let stopAfterS = $state(MAX_STOP_S);

	let recordingSince = $state<number | null>(null);
	let lastResult = $state<RaceRecording | null>(null);
	let notices = $state<{ id: number; text: string }[]>([]);

	let queue = $state<QueueSummary[]>([]);
	let uploading = $state<{ id: string; phase: UploadPhase; p: number } | null>(null);

	let wakeLock = $state<'aktiv' | 'nicht möglich' | 'aus'>('aus');
	let storageFree = $state<number | null>(null);

	const caps = {
		bluetooth: !!bluetooth(),
		camera: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
		recorder: typeof MediaRecorder !== 'undefined',
		wakeLock: typeof navigator !== 'undefined' && 'wakeLock' in navigator,
		secure: typeof window !== 'undefined' && window.isSecureContext
	};

	// ---------------------------------------------------------------------------------------
	// Bereitschaft
	// ---------------------------------------------------------------------------------------

	/** Status vom Server gilt 2 Minuten (kurzer Netzausfall soll nicht alles stoppen) */
	const statusFresh = $derived(statusOkAt > 0 && now - statusOkAt < 120_000);
	const participants = $derived(
		status ? status.participants.athletes + status.participants.groups : 0
	);
	const timingReady = $derived(simulation || timingStatus === 'verbunden');
	const cameraReady = $derived(!!stream && caps.recorder);
	const unsupportedMode = $derived(
		!!snapshot && snapshot.mode !== 'unknown' && !isSupportedMode(snapshot.mode)
	);
	const armed = $derived(
		statusFresh &&
			!!status?.armed &&
			participants > 0 &&
			timingReady &&
			cameraReady &&
			!unsupportedMode &&
			!status.timingConflict
	);
	const recording = $derived(recordingSince !== null);
	/** Seitenverhältnis der Kamera (Querformat 16/9, hochkant z. B. 9/16) */
	let shown = $state({ w: 0, h: 0 });
	const aspect = $derived(
		shown.w && shown.h
			? `${shown.w} / ${shown.h}`
			: videoMeta.width && videoMeta.height
				? `${videoMeta.width} / ${videoMeta.height}`
				: '16 / 9'
	);
	const onPreviewSize = (e: Event) => {
		const v = e.currentTarget as HTMLVideoElement;
		shown = { w: v.videoWidth, h: v.videoHeight };
	};

	const checks = $derived([
		{
			ok: statusFresh && participants > 0,
			label:
				participants > 0
					? `${status!.participants.athletes} einzeln · ${status!.participants.groups} Training${status!.participants.groups === 1 ? '' : 's'} (alle)`
					: 'Niemand verbunden – QR-Code scannen'
		},
		{
			ok: timingReady && !status?.timingConflict && !unsupportedMode,
			label: status?.timingConflict
				? 'Diese Zeitmessung nutzt schon eine andere Station'
				: unsupportedMode
					? `Modus nicht unterstützt: ${MODE_LABELS[snapshot!.mode]}`
					: simulation
						? 'Simulation (keine Zeitmessung)'
						: timingStatus === 'verbunden'
							? `Zeitmessung verbunden${timingName ? ` (${timingName})` : ''}`
							: timingStatus === 'getrennt'
								? 'Zeitmessung nicht verbunden'
								: 'Verbinde mit Zeitmessung …'
		},
		{
			ok: cameraReady,
			label: cameraReady
				? `Kamera bereit · ${videoMeta.width}×${videoMeta.height} · ${Math.round(videoMeta.fps)} FPS`
				: (cameraError ?? 'Kamera nicht bereit')
		},
		{
			ok: statusFresh,
			label: statusFresh ? 'Server erreichbar' : (statusError ?? 'Verbinde mit Server …')
		}
	]);

	const joinUrl = $derived(
		status
			? `${page.url.origin}/station/beitreten?code=${encodeURIComponent(status.joinToken)}`
			: ''
	);
	const qr = $derived(
		joinUrl
			? renderSVG(joinUrl, { ecc: 'M', border: 2, whiteColor: '#ffffff', blackColor: '#000000' })
			: ''
	);

	const elapsed = $derived(recordingSince ? Math.max(0, now - recordingSince) : 0);
	const fmtElapsed = (ms: number) =>
		`${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

	let noticeId = 0;
	function notify(text: string) {
		const id = ++noticeId;
		notices = [...notices, { id, text }].slice(-4);
		setTimeout(() => (notices = notices.filter((n) => n.id !== id)), 20_000);
	}

	// ---------------------------------------------------------------------------------------
	// Server-Status
	// ---------------------------------------------------------------------------------------

	async function ensureIdentity() {
		identity ??= loadIdentity() ?? (await registerIdentity());
		return identity;
	}

	let polling = false;
	async function pollStatus() {
		if (polling) return;
		polling = true;
		try {
			const id = await ensureIdentity();
			status = await stationCall<StationStatus>(id, '/api/station/status', {
				json: { timingId: timing.info?.id ?? null, timingName: timing.info?.name ?? null }
			});
			statusOkAt = Date.now();
			statusError = null;
		} catch (err) {
			if (err instanceof StationApiError && err.status === 401) {
				// Identität unbekannt (z. B. gelöscht) → neu anmelden
				forgetIdentity();
				identity = null;
			}
			statusError = err instanceof Error ? err.message : 'Server nicht erreichbar';
		} finally {
			polling = false;
		}
	}

	// ---------------------------------------------------------------------------------------
	// Zeitmessung (Bluetooth, nur lesen)
	// ---------------------------------------------------------------------------------------

	const DEVICE_KEY = 'kamera-station-zeitmessung';
	const recorder = new RaceRecorder();

	const timing = new TimingConnection({
		snapshot: (s) => onSnapshot(s),
		change: () => {
			timingStatus = timing.status;
			timingName = timing.info?.name ?? null;
			timingError = timing.lastError;
			if (timing.status === 'verbunden' && timing.device)
				try {
					localStorage.setItem(DEVICE_KEY, timing.device.id);
				} catch {
					// egal
				}
		},
		lost: () => {
			recorder.onDisconnect();
			snapshot = null;
		}
	});

	async function connectTiming() {
		timingError = null;
		try {
			await timing.choose();
			void pollStatus();
		} catch (err) {
			// Auswahldialog abgebrochen ist kein Fehler
			if (err instanceof DOMException && err.name === 'NotFoundError') return;
			timingError = err instanceof Error ? err.message : String(err);
		}
	}

	function onSnapshot(s: RaceSnapshot) {
		snapshot = s;
		handle(recorder.onSnapshot(s, Date.now()));
	}

	// ---------------------------------------------------------------------------------------
	// Kamera und Aufnahme
	// ---------------------------------------------------------------------------------------

	const CAMERA_KEY = 'kamera-station-kamera';

	async function startCamera(deviceId?: string) {
		cameraError = null;
		if (!caps.camera) {
			cameraError = caps.secure
				? 'Dieser Browser kann nicht auf die Kamera zugreifen.'
				: 'Kamera nur über HTTPS verfügbar.';
			return;
		}
		if (recording) return; // nicht mitten in einer Aufnahme wechseln
		stream?.getTracks().forEach((t) => t.stop());
		stream = null;
		try {
			// 4:3 = ganzer Kamerasensor (mehr Bild); 16:9 schneidet oben/unten bzw. seitlich ab
			const full = frame === 'voll';
			const video = {
				...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: 'environment' }),
				// Full HD (bzw. 1440×1080 bei 4:3) – direkt in der richtigen Größe, ohne Umrechnen
				width: { ideal: full ? 1440 : 1920 },
				height: { ideal: 1080 },
				aspectRatio: { ideal: full ? 4 / 3 : 16 / 9 },
				frameRate: { ideal: 60, max: 60 },
				// echtes Kamerabild statt vom Browser zugeschnitten/skaliert
				resizeMode: { ideal: 'none' }
			} as unknown as MediaTrackConstraints;
			// Zoom ausdrücklich anfragen – sonst gibt Chrome ihn oft nicht frei
			const s = await navigator.mediaDevices
				.getUserMedia({ audio: false, video: { ...video, zoom: true } as MediaTrackConstraints })
				.catch(() => navigator.mediaDevices.getUserMedia({ audio: false, video }));
			const track = s.getVideoTracks()[0];
			setupZoom(track);
			const st = track.getSettings();
			videoMeta = { width: st.width ?? 0, height: st.height ?? 0, fps: st.frameRate ?? 30 };
			cameraId = st.deviceId ?? deviceId ?? '';
			track.addEventListener('ended', () => {
				cameraError = 'Kamera wurde getrennt.';
				stream = null;
				handle(recorder.stop(Date.now(), 'interrupted'));
			});
			stream = s;
			try {
				localStorage.setItem(CAMERA_KEY, cameraId);
			} catch {
				// egal
			}
			cameras = (await navigator.mediaDevices.enumerateDevices()).filter(
				(d) => d.kind === 'videoinput'
			);
		} catch (err) {
			const name = err instanceof DOMException ? err.name : '';
			cameraError =
				name === 'NotAllowedError'
					? 'Kamera-Zugriff verweigert. Bitte in den Browser-Einstellungen erlauben.'
					: name === 'NotReadableError'
						? 'Kamera wird von einer anderen App benutzt.'
						: name === 'OverconstrainedError' && deviceId
							? 'Diese Kamera ist nicht verfügbar.'
							: 'Kamera konnte nicht gestartet werden.';
			if (name === 'OverconstrainedError' && deviceId) return startCamera();
		}
	}

	$effect(() => {
		if (previewEl && previewEl.srcObject !== stream) previewEl.srcObject = stream;
	});

	// ---------------------------------------------------------------------------------------
	// Zoom mit zwei Fingern (bzw. Mausrad am PC) – so weit, wie die Kamera es erlaubt
	// ---------------------------------------------------------------------------------------

	const ZOOM_KEY = 'kamera-station-zoom';
	const FRAME_KEY = 'kamera-station-format';
	/** Bildausschnitt: ganzer Sensor (4:3, mehr Bild) oder Breitbild (16:9) */
	let frame = $state<'voll' | 'breit'>('voll');
	function setFrame(value: 'voll' | 'breit') {
		frame = value;
		try {
			localStorage.setItem(FRAME_KEY, value);
		} catch {
			// egal
		}
		void startCamera(cameraId || undefined);
	}
	let zoomCaps = $state<{ min: number; max: number; step: number } | null>(null);
	let zoom = $state(1);
	let zoomVisibleUntil = $state(0);
	let pinch: { dist: number; zoom: number } | null = null;
	let zoomPending: number | null = null;

	function setupZoom(track: MediaStreamTrack) {
		const c = (track.getCapabilities?.() ?? {}) as {
			zoom?: { min?: number; max?: number; step?: number };
		};
		const z = c.zoom;
		zoomCaps =
			z && typeof z.min === 'number' && typeof z.max === 'number' && z.max > z.min
				? { min: z.min, max: z.max, step: z.step || 0.1 }
				: null;
		const current = (track.getSettings() as { zoom?: number }).zoom;
		zoom = current ?? 1;
		if (!zoomCaps) return;
		let saved = NaN;
		try {
			saved = Number(localStorage.getItem(ZOOM_KEY));
		} catch {
			// egal
		}
		if (saved > 0) setZoom(saved);
	}

	/** Zoom setzen (gedrosselt auf ein Bild pro Frame) */
	function setZoom(value: number) {
		if (!zoomCaps) return;
		const { min, max, step } = zoomCaps;
		zoom = Math.min(max, Math.max(min, Math.round(value / step) * step));
		zoomVisibleUntil = Date.now() + 1500;
		if (zoomPending !== null) return;
		zoomPending = requestAnimationFrame(() => {
			zoomPending = null;
			const track = stream?.getVideoTracks()[0];
			void track
				?.applyConstraints({ advanced: [{ zoom } as MediaTrackConstraintSet] })
				.catch(() => {});
			try {
				localStorage.setItem(ZOOM_KEY, String(zoom));
			} catch {
				// egal
			}
		});
	}

	const fingerDist = (t: TouchList) =>
		Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
	function onTouchStart(e: TouchEvent) {
		if (e.touches.length === 2) pinch = { dist: fingerDist(e.touches), zoom };
	}
	function onTouchMove(e: TouchEvent) {
		if (!pinch || e.touches.length !== 2) return;
		setZoom(pinch.zoom * (fingerDist(e.touches) / pinch.dist));
	}
	function onTouchEnd(e: TouchEvent) {
		if (e.touches.length < 2) pinch = null;
	}
	function onWheel(e: WheelEvent) {
		if (!zoomCaps) return;
		e.preventDefault();
		setZoom(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08));
	}
	const fmtZoom = (z: number) => `${(Math.round(z * 10) / 10).toFixed(1).replace('.', ',')}×`;

	/** Aufnahme von Hand beenden (z. B. Sturz, den die Zeitmessung nicht meldet) */
	function stopNow() {
		handle(recorder.stop(Date.now(), 'manual'));
	}

	// Bahnen an/aus: ausgeschaltete Bahnen werden nicht zugeordnet (z. B. nur eine Bahn belegt)
	const LANES_KEY = 'kamera-station-bahnen';
	let lanes = $state({ a: true, b: true });
	function setLanes(next: { a: boolean; b: boolean }) {
		if (!next.a && !next.b) return;
		lanes = next;
		try {
			localStorage.setItem(LANES_KEY, JSON.stringify(next));
		} catch {
			// egal
		}
	}
	$effect(() => {
		recorder.setLanes(lanes);
	});

	// ---------------------------------------------------------------------------------------
	// Fernsteuerung: verbundene Handys sehen den Zustand und schicken Befehle
	// ---------------------------------------------------------------------------------------

	let remoteBusy = false;
	async function pollRemote() {
		// nur wenn jemand verbunden ist – sonst kann ohnehin niemand fernsteuern
		if (remoteBusy || !identity || document.hidden || !participants) return;
		remoteBusy = true;
		try {
			const res = await stationCall<{
				commands: { id: string; command: string; value: string | null }[];
			}>(identity, '/api/station/befehle', {
				json: {
					state: {
						recording,
						recordingSince,
						armed,
						camera: !!stream,
						timing: timingReady
							? simulation
								? 'Simulation'
								: (timingName ?? 'Zeitmessung')
							: null,
						zoom: zoomCaps ? zoom : null,
						zoomMin: zoomCaps?.min ?? null,
						zoomMax: zoomCaps?.max ?? null,
						lanes
					}
				}
			});
			for (const c of res.commands) {
				if (c.command === 'stop') {
					if (recording) {
						stopNow();
						notify('Aufnahme per Fernsteuerung gestoppt.');
					}
				} else if (c.command === 'zoom') {
					const z = Number(c.value);
					if (z > 0) setZoom(z);
				} else if (c.command === 'lanes' && c.value) {
					try {
						const v = JSON.parse(c.value) as { a?: unknown; b?: unknown };
						setLanes({ a: v.a !== false, b: v.b !== false });
					} catch {
						// ungültig
					}
				}
			}
		} catch {
			// nächster Versuch gleich
		} finally {
			remoteBusy = false;
		}
	}

	const STOP_KEY = 'kamera-station-stopp';
	$effect(() => {
		recorder.setTimeoutMs(stopAfterS * 1000);
		try {
			localStorage.setItem(STOP_KEY, String(stopAfterS));
		} catch {
			// egal
		}
	});

	function pickMime() {
		const candidates = [
			'video/mp4;codecs=avc1.640028',
			'video/mp4;codecs=avc1',
			'video/mp4',
			'video/webm;codecs=vp9',
			'video/webm;codecs=vp8',
			'video/webm'
		];
		return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
	}

	interface Active {
		id: string;
		media: MediaRecorder;
		chunks: Blob[];
		meta: { width: number; height: number; fps: number };
		discard: string | null;
		result: RaceRecording | null;
		stoppedAt: number;
	}
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nur Verwaltung, nicht für die Anzeige
	const active = new Map<string, Active>();

	function handle(cmds: RecorderCommand[]) {
		for (const c of cmds) {
			if (c.type === 'start') startRecording(c.id, c.startedAt);
			else stopRecording(c.recording);
		}
	}

	function startRecording(id: string, startedAt: number) {
		if (!stream) return;
		uploadAbort?.abort(); // Upload pausieren, damit die Aufnahme flüssig bleibt
		const mime = pickMime();
		let media: MediaRecorder;
		try {
			media = new MediaRecorder(stream, {
				...(mime ? { mimeType: mime } : {}),
				// Bitrate passend zur Auflösung: scharf genug zum Hineinzoomen
				videoBitsPerSecond: Math.round(
					Math.min(
						16_000_000,
						Math.max(8_000_000, videoMeta.width * videoMeta.height * (videoMeta.fps || 30) * 0.15)
					)
				)
			});
		} catch {
			notify('Aufnahme konnte nicht gestartet werden.');
			handle(recorder.stop(Date.now(), 'interrupted'));
			return;
		}
		const a: Active = {
			id,
			media,
			chunks: [],
			meta: { ...videoMeta },
			discard: null,
			result: null,
			stoppedAt: 0
		};
		active.set(id, a);
		media.ondataavailable = (e) => {
			if (e.data.size) a.chunks.push(e.data);
		};
		media.onstop = () => void finishRecording(a);
		media.start(1000);
		recordingSince = startedAt;
		lastResult = null;

		// Beim Server melden: Zugriff zum Startzeitpunkt festhalten
		if (identity)
			stationCall<{ accepted: boolean }>(identity, '/api/station/aufnahmen/start', {
				json: { id, startedAt, mode: snapshot?.mode ?? 'unknown' }
			})
				.then((r) => {
					if (!r.accepted) {
						a.discard = 'Beim Start war niemand verbunden – Aufnahme verworfen.';
						handle(recorder.stop(Date.now(), 'aborted'));
					}
				})
				.catch(() => {
					// offline: wird beim Upload nachgeholt (zählt trotzdem die Startzeit)
				});
	}

	function stopRecording(result: RaceRecording) {
		const a = active.get(result.id);
		recordingSince = null;
		if (!a) return;
		a.result = result;
		a.stoppedAt = Date.now();
		if (a.media.state !== 'inactive') a.media.stop();
		else void finishRecording(a);
	}

	async function finishRecording(a: Active) {
		if (!a.result) return; // Kamera-Ende o. Ä. – wird über stop() abgeschlossen
		active.delete(a.id);
		const r = a.result;
		if (a.discard) return notify(a.discard);
		lastResult = r;
		if (!r.lanes.length) return notify('Keine aktive Bahn im Rennen – Aufnahme verworfen.');
		// Schnipsel ohne jedes Ergebnis (z. B. Start sofort wieder abgebrochen) nicht hochladen
		const hasData = r.lanes.some((l) => l.timeMs !== null || l.reactionMs !== null);
		if (!hasData && a.stoppedAt - r.startedAt < 2000)
			return notify('Sehr kurze Aufnahme ohne Ergebnis – nicht gespeichert.');
		const blob = new Blob(a.chunks, { type: a.media.mimeType || 'video/webm' });
		if (!blob.size) return notify('Die Aufnahme ist leer – bitte Kamera prüfen.');
		try {
			await enqueue(r, blob, a.meta);
		} catch {
			notify('Aufnahme konnte nicht gespeichert werden (Speicher voll?).');
			return;
		}
		await refreshQueue();
		void checkStorage();
	}

	// ---------------------------------------------------------------------------------------
	// Upload-Warteschlange
	// ---------------------------------------------------------------------------------------

	let uploadAbort: AbortController | null = null;

	async function refreshQueue() {
		try {
			queue = await summaries();
		} catch {
			// IndexedDB nicht verfügbar
		}
	}

	async function uploadNext() {
		if (uploadAbort || recording || !identity || !navigator.onLine) return;
		const next = queue.find((q) => q.state === 'wartet' && q.nextAttemptAt <= Date.now());
		if (!next) return;
		const ctrl = new AbortController();
		uploadAbort = ctrl;
		uploading = { id: next.id, phase: 'vorbereiten', p: 0 };
		try {
			await processItem(
				identity,
				next.id,
				(phase, p) => (uploading = { id: next.id, phase, p }),
				ctrl.signal
			);
		} catch {
			// Fehler steht in der Warteschlange
		} finally {
			uploadAbort = null;
			uploading = null;
			await refreshQueue();
		}
	}

	async function retryItem(id: string) {
		const item = await getItem(id);
		if (item) await putItem({ ...item, state: 'wartet', nextAttemptAt: 0, error: null });
		await refreshQueue();
	}

	async function removeItem(id: string, ask: boolean) {
		if (ask && !confirm('Diese Aufnahme endgültig löschen? Sie wird nicht hochgeladen.')) return;
		await deleteItem(id);
		await refreshQueue();
	}

	async function checkStorage() {
		try {
			const est = await navigator.storage?.estimate?.();
			if (est?.quota !== undefined && est.usage !== undefined) storageFree = est.quota - est.usage;
		} catch {
			// unbekannt
		}
	}

	// ---------------------------------------------------------------------------------------
	// Bildschirm wach halten
	// ---------------------------------------------------------------------------------------

	let lock: { release(): Promise<void>; addEventListener(t: string, f: () => void): void } | null =
		null;
	async function keepAwake() {
		if (!caps.wakeLock || document.visibilityState !== 'visible') return;
		try {
			lock = await (
				navigator as Navigator & { wakeLock: { request(t: 'screen'): Promise<typeof lock> } }
			).wakeLock.request('screen');
			wakeLock = 'aktiv';
			lock?.addEventListener('release', () => (wakeLock = 'aus'));
		} catch {
			wakeLock = 'nicht möglich';
		}
	}

	// ---------------------------------------------------------------------------------------
	// Lebenszyklus
	// ---------------------------------------------------------------------------------------

	$effect(() => {
		recorder.setArmed(armed);
	});

	onMount(() => {
		void (async () => {
			// Uploads, die beim letzten Mal mittendrin abgebrochen wurden, wieder freigeben
			try {
				for (const q of await summaries())
					if (q.state === 'laedt') {
						const item = await getItem(q.id);
						if (item) await putItem({ ...item, state: 'wartet', nextAttemptAt: 0 });
					}
			} catch {
				notify(
					'Lokaler Speicher nicht verfügbar – Aufnahmen können nicht zwischengespeichert werden.'
				);
			}
			await refreshQueue();
			await pollStatus();
			let saved = '';
			try {
				saved = localStorage.getItem(CAMERA_KEY) ?? '';
				if (localStorage.getItem(FRAME_KEY) === 'breit') frame = 'breit';
				const stop = Number(localStorage.getItem(STOP_KEY));
				if (stop >= 3 && stop <= MAX_STOP_S) stopAfterS = Math.round(stop);
				const l = JSON.parse(localStorage.getItem(LANES_KEY) ?? 'null') as {
					a?: unknown;
					b?: unknown;
				} | null;
				if (l) setLanes({ a: l.a !== false, b: l.b !== false });
			} catch {
				// egal
			}
			await startCamera(saved || undefined);
			if (!simulation) {
				let dev: string | null = null;
				try {
					dev = localStorage.getItem(DEVICE_KEY);
				} catch {
					// egal
				}
				try {
					await timing.restore(dev);
				} catch {
					// muss neu ausgewählt werden
				}
			}
			void checkStorage();
		})();
		void keepAwake();

		const tick = setInterval(() => {
			now = Date.now();
			handle(recorder.tick(now));
		}, 100);
		const poll = setInterval(() => void pollStatus(), 8000);
		const up = setInterval(() => void uploadNext(), 3000);
		const remote = setInterval(() => void pollRemote(), 1500);
		const onVisible = () => {
			if (document.visibilityState === 'visible') {
				void keepAwake();
				void pollStatus();
			}
		};
		const onUnload = (e: BeforeUnloadEvent) => {
			if (recording || uploadAbort) e.preventDefault();
		};
		document.addEventListener('visibilitychange', onVisible);
		window.addEventListener('beforeunload', onUnload);
		return () => {
			clearInterval(tick);
			clearInterval(poll);
			clearInterval(up);
			clearInterval(remote);
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('beforeunload', onUnload);
			handle(recorder.stop(Date.now(), 'interrupted'));
			uploadAbort?.abort();
			timing.disconnect();
			stream?.getTracks().forEach((t) => t.stop());
			void lock?.release().catch(() => {});
		};
	});

	// ---------------------------------------------------------------------------------------
	// Simulation (Test ohne Zeitmessung: ?simulation=1)
	// ---------------------------------------------------------------------------------------

	const simLane = (state: LaneSnapshot['state'], climb = 0, reaction = 0): LaneSnapshot => ({
		state,
		reactionTime: reaction,
		climbingTime: climb,
		extra: 'training_classic',
		timeIsCalculated: false
	});
	let simStart = 0;
	function sim(kind: 'start' | 'run' | 'finish' | 'falsestart' | 'reset' | 'release') {
		const t = () => Date.now() - simStart;
		const send = (state: RaceSnapshot['state'], lanes: LaneSnapshot[], currentTime: number) =>
			onSnapshot({
				state,
				lanes,
				currentTime,
				mode:
					lanes[0]?.extra === 'start_on_release'
						? 'start_on_release'
						: lanes.length
							? 'training_classic'
							: 'unknown'
			});
		if (kind === 'start') {
			simStart = Date.now();
			send('STARTING', [simLane('RUNNING_FOOT_DOWN'), simLane('RUNNING_FOOT_DOWN')], 0);
		} else if (kind === 'run')
			send('RUNNING', [simLane('RUNNING', 0, 3180), simLane('RUNNING', 0, 3210)], t());
		else if (kind === 'finish')
			send('FINISHED', [simLane('FINISHED', 6123, 3180), simLane('FINISHED', 7001, 3210)], t());
		else if (kind === 'falsestart')
			send('FINISHED', [simLane('FALSE_START', 0, 2950), simLane('WILDCARD', 0, 0)], t());
		else if (kind === 'reset') send('IDLE', [simLane('IDLE'), simLane('IDLE')], 0);
		else
			send(
				'IDLE',
				[
					{ ...simLane('IDLE'), extra: 'start_on_release' },
					{ ...simLane('IDLE'), extra: 'start_on_release' }
				],
				0
			);
	}

	const queueLabel = (q: QueueSummary) =>
		q.state === 'verworfen'
			? 'Verworfen'
			: q.state === 'fehler'
				? 'Fehler'
				: uploading?.id === q.id
					? uploading.phase === 'vorbereiten'
						? `Vorbereiten ${Math.round(uploading.p * 100)} %`
						: `Hochladen ${Math.round(uploading.p * 100)} %`
					: q.error
						? `Neuer Versuch ${q.nextAttemptAt > now ? `in ${Math.ceil((q.nextAttemptAt - now) / 1000)} s` : 'gleich'}`
						: recording
							? 'Wartet (nach dem Rennen)'
							: 'Wartet';
	const clock = new Intl.DateTimeFormat('de-CH', {
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	});
</script>

<svelte:head>
	<title>Kamera-Station · Speed Planner</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="min-h-dvh bg-bg pt-safe pb-safe text-text">
	<!-- Aufnahme-Banner: groß, rot, pulsierend -->
	{#if recording}
		<div
			class="sticky top-0 z-30 flex items-center justify-center gap-3 bg-red-600 py-3 text-white shadow-lg"
			role="status"
		>
			<span class="size-4 animate-ping rounded-full bg-white"></span>
			<span class="text-2xl font-black tracking-wider">AUFNAHME</span>
			<span class="time text-2xl font-black">{fmtElapsed(elapsed)}</span>
			<button
				class="ml-2 flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-sm font-bold text-red-600"
				onclick={stopNow}
			>
				<Square class="size-4 fill-current" /> Stopp
			</button>
		</div>
	{/if}

	<div
		class="mx-auto grid max-w-[1600px] gap-3 p-3 md:grid-cols-[minmax(0,1fr)_240px] md:p-4 lg:grid-cols-[minmax(0,1fr)_280px]"
	>
		<!-- Vorschau -->
		<div class="flex flex-col gap-3">
			<!-- Vorschau so groß wie möglich, im Seitenverhältnis der Kamera (auch hochkant) -->
			<div
				class="relative mx-auto w-full overflow-hidden rounded-2xl bg-black {recording
					? 'ring-4 ring-red-600'
					: armed
						? 'ring-2 ring-success'
						: ''}"
				style="aspect-ratio: {aspect}; max-width: calc(80dvh * {aspect}); touch-action: pan-y"
				role="application"
				aria-label="Kamera-Vorschau (mit zwei Fingern zoomen)"
				ontouchstart={onTouchStart}
				ontouchmove={onTouchMove}
				ontouchend={onTouchEnd}
				ontouchcancel={onTouchEnd}
				onwheel={onWheel}
			>
				<video
					bind:this={previewEl}
					class="h-full w-full object-contain"
					onloadedmetadata={onPreviewSize}
					onresize={onPreviewSize}
					autoplay
					muted
					playsinline
				></video>
				<!-- Zoomstufe: beim Zoomen groß, sonst klein, wenn nicht 1× -->
				{#if zoomCaps && (now < zoomVisibleUntil || Math.abs(zoom - 1) > 0.05)}
					<span
						class="pointer-events-none absolute top-3 right-3 rounded-full bg-black/60 px-3 py-1 font-bold text-white transition-all {now <
						zoomVisibleUntil
							? 'text-xl'
							: 'text-xs'}"
					>
						{fmtZoom(zoom)}
					</span>
				{/if}
				{#if recording}
					<button
						class="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-red-600 px-6 py-3 text-lg font-black text-white shadow-xl"
						onclick={stopNow}
					>
						<Square class="size-5 fill-current" /> Aufnahme stoppen
					</button>
				{/if}
				{#if !stream}
					<div
						class="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white/80"
					>
						<div class="flex flex-col items-center gap-3">
							<Camera class="size-10" />
							<p>{cameraError ?? 'Kamera wird gestartet …'}</p>
							<button class="btn-primary" onclick={() => startCamera(cameraId || undefined)}>
								Kamera starten
							</button>
						</div>
					</div>
				{/if}
				<span
					class="absolute top-3 left-3 rounded-full px-3 py-1 text-xs font-bold {recording
						? 'bg-red-600 text-white'
						: armed
							? 'bg-success text-black'
							: 'bg-black/60 text-white'}"
				>
					{recording ? '● Aufnahme' : armed ? 'Bereit – startet automatisch' : 'Nicht bereit'}
				</span>
			</div>

			<!-- Hinweise -->
			{#each notices as n (n.id)}
				<p
					class="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm"
				>
					<CircleAlert class="mt-0.5 size-4 shrink-0 text-amber-500" />
					{n.text}
				</p>
			{/each}

			<!-- Letztes Ergebnis -->
			{#if lastResult}
				<section class="card p-3">
					<p class="mb-2 text-xs font-semibold text-muted">Letztes Rennen</p>
					<div class="grid grid-cols-2 gap-2">
						{#each lastResult.lanes as l (l.lane)}
							<div class="rounded-xl bg-surface-2 p-2">
								<p class="text-xs text-muted">Bahn {laneName(l.lane)}</p>
								<p class="time text-xl font-extrabold">{runResultLabel(l.status, l.timeMs)}</p>
								{#if l.reactionMs !== null}
									<p class="text-xs text-muted">RT {formatMs(l.reactionMs)}</p>
								{/if}
							</div>
						{/each}
					</div>
				</section>
			{/if}

			<!-- Steuerung -->
			<section class="grid gap-3 card p-4 sm:grid-cols-2">
				<div class="flex flex-col gap-2">
					<span class="text-sm font-medium text-muted">Zeitmessung (Bluetooth)</span>
					{#if simulation}
						<p class="text-sm">Simulation aktiv</p>
					{:else if !caps.bluetooth}
						<p class="text-sm text-danger">
							Dieser Browser unterstützt kein Web Bluetooth. Bitte Chrome auf Android verwenden.
						</p>
					{:else if timingStatus === 'getrennt'}
						<button
							class="btn-primary flex items-center justify-center gap-2"
							onclick={connectTiming}
						>
							<Bluetooth class="size-4" /> Zeitmessung verbinden
						</button>
					{:else}
						<button
							class="btn-secondary flex items-center justify-center gap-2"
							onclick={() => timing.disconnect()}
							disabled={recording}
						>
							<BluetoothOff class="size-4" /> Trennen
						</button>
					{/if}
					{#if timingError}<p class="text-xs text-danger">{timingError}</p>{/if}
					<p class="text-xs text-muted">
						Nur lesend – die Station steuert die Zeitmessung nicht und ändert keine Einstellungen.
					</p>
				</div>
				<label class="flex flex-col gap-2">
					<span class="text-sm font-medium text-muted">Kamera</span>
					<select
						class="input"
						value={cameraId}
						disabled={recording || cameras.length < 2}
						onchange={(e) => startCamera(e.currentTarget.value)}
					>
						{#each cameras as c, i (c.deviceId)}
							<option value={c.deviceId}>{c.label || `Kamera ${i + 1}`}</option>
						{:else}
							<option value="">Standard-Kamera</option>
						{/each}
					</select>
					<span class="text-xs text-muted">
						{#if zoomCaps}
							Zoomen: mit zwei Fingern im Bild ({fmtZoom(zoomCaps.min)} – {fmtZoom(zoomCaps.max)})
						{:else if stream}
							Zoom: von dieser Kamera im Browser nicht unterstützt
						{/if}
					</span>
					<span class="mt-1 text-sm font-medium text-muted">Bildausschnitt</span>
					<div class="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
						{#each [{ key: 'voll', label: 'Ganzer Sensor (4:3)' }, { key: 'breit', label: 'Breit (16:9)' }] as f (f.key)}
							<button
								type="button"
								class="rounded-lg py-1.5 text-xs font-semibold transition {frame === f.key
									? 'bg-surface text-text shadow'
									: 'text-muted'}"
								disabled={recording}
								onclick={() => setFrame(f.key as 'voll' | 'breit')}
							>
								{f.label}
							</button>
						{/each}
					</div>
					<span class="text-xs text-muted">
						4:3 zeigt das komplette Kamerabild – am meisten von der Wand.
						{#if stream}
							Aktuell {videoMeta.width}×{videoMeta.height} · {cameras.length}
							{cameras.length === 1 ? 'Kamera' : 'Kameras'} für den Browser verfügbar.
						{/if}
					</span>
				</label>
				<div class="flex flex-col gap-2 sm:col-span-2">
					<span class="text-sm font-medium text-muted">Bahnen filmen</span>
					<div class="grid grid-cols-2 gap-2">
						{#each ['a', 'b'] as const as lane (lane)}
							<button
								type="button"
								class="rounded-lg py-2 text-sm font-semibold transition {lanes[lane]
									? 'bg-accent text-accent-contrast'
									: 'bg-surface-2 text-muted line-through'}"
								onclick={() => setLanes({ ...lanes, [lane]: !lanes[lane] })}
							>
								Bahn {lane.toUpperCase()} · {lanes[lane] ? 'an' : 'aus'}
							</button>
						{/each}
					</div>
					<span class="text-xs text-muted">
						Nur eine Bahn belegt? Die andere ausschalten – sie wird dann nicht zugeordnet und die
						Aufnahme stoppt, sobald die aktive Bahn fertig ist. Geht auch vom Handy aus (Auto-Record
						→ Kamera fernsteuern).
					</span>
				</div>
				<label class="flex flex-col gap-2 sm:col-span-2">
					<span class="flex items-center justify-between text-sm font-medium text-muted">
						<span class="flex items-center gap-1.5">
							<Timer class="size-4" /> Automatisch stoppen
						</span>
						<span class="time text-base font-bold text-text">nach {stopAfterS} s</span>
					</span>
					<input
						type="range"
						class="w-full accent-[var(--accent)]"
						min="3"
						max={MAX_STOP_S}
						step="1"
						bind:value={stopAfterS}
					/>
					<span class="text-xs text-muted">
						Kletterzeit ab dem Startsignal – falls ein Sturz nicht gemeldet wird. Ziel, Fehlstart
						und Abbruch stoppen wie gewohnt sofort.
					</span>
					<span class="text-xs text-muted">
						Bildschirm wach: {wakeLock}{storageFree !== null
							? ` · Speicher frei: ${formatBytes(storageFree)}`
							: ''}
					</span>
				</label>
			</section>

			{#if simulation}
				<section class="card p-4">
					<p class="mb-2 text-sm font-bold">Simulation</p>
					<div class="grid grid-cols-3 gap-2 text-sm">
						<button class="btn-secondary" onclick={() => sim('start')}>Start</button>
						<button class="btn-secondary" onclick={() => sim('run')}>Läuft</button>
						<button class="btn-secondary" onclick={() => sim('finish')}>Ziel</button>
						<button class="btn-secondary" onclick={() => sim('falsestart')}>Fehlstart</button>
						<button class="btn-secondary" onclick={() => sim('reset')}>Abbruch</button>
						<button class="btn-secondary" onclick={() => sim('release')}>Loslassen-Modus</button>
					</div>
				</section>
			{/if}
		</div>

		<!-- Seitenleiste: QR-Code immer sichtbar -->
		<aside class="flex flex-col gap-4 md:sticky md:top-4 md:self-start">
			<section class="flex flex-col items-center gap-3 card p-4 text-center">
				<div class="flex w-full items-center justify-between text-sm">
					<span class="font-bold">Verbinden</span>
					<span class="flex items-center gap-1.5 text-muted">
						<Users class="size-4" />
						{status?.participants.athletes ?? 0} einzeln · {status?.participants.groups ?? 0} Tr.
					</span>
				</div>
				{#if qr}
					<div class="w-full max-w-56 rounded-xl bg-white p-2 [&>svg]:h-auto [&>svg]:w-full">
						<!-- eslint-disable-next-line svelte/no-at-html-tags -- selbst erzeugtes SVG -->
						{@html qr}
					</div>
					<p class="text-xs text-muted">
						Eine Person scannt und wählt „Alle im Training“ – dann bekommen alle Teilnehmenden die
						Videos. Der Code wechselt alle paar Minuten.
					</p>
				{:else}
					<div
						class="grid aspect-square w-full max-w-64 place-items-center rounded-xl bg-surface-2"
					>
						<p class="p-4 text-xs text-muted">{statusError ?? 'Code wird geladen …'}</p>
					</div>
				{/if}
			</section>

			<section class="card p-4">
				<ul class="flex flex-col gap-2 text-sm">
					{#each checks as c, i (i)}
						<li class="flex items-start gap-2">
							{#if c.ok}
								<CircleCheck class="mt-0.5 size-4 shrink-0 text-success" />
							{:else}
								<CircleAlert class="mt-0.5 size-4 shrink-0 text-amber-500" />
							{/if}
							<span>{c.label}</span>
						</li>
					{/each}
				</ul>
				{#if snapshot}
					<p class="mt-3 text-xs text-muted">
						Rennen: {snapshot.state} · {MODE_LABELS[snapshot.mode]}
					</p>
				{/if}
			</section>

			<section class="card p-4">
				<h2 class="mb-2 flex items-center gap-2 text-sm font-bold">
					<CloudUpload class="size-4" /> Uploads
					{#if queue.length}<span class="text-muted">({queue.length})</span>{/if}
				</h2>
				{#if !queue.length}
					<p class="text-xs text-muted">Alles hochgeladen.</p>
				{/if}
				<ul class="flex flex-col gap-2">
					{#each queue as q (q.id)}
						<li class="rounded-xl bg-surface-2 p-2 text-xs">
							<div class="flex items-center justify-between gap-2">
								<span class="font-semibold">{clock.format(q.recording.startedAt)}</span>
								<span class={q.state === 'fehler' ? 'text-danger' : 'text-muted'}>
									{queueLabel(q)}
								</span>
							</div>
							{#if q.error}<p class="mt-1 text-muted">{q.error}</p>{/if}
							{#if q.state === 'fehler' || q.state === 'verworfen' || (q.state === 'wartet' && q.error)}
								<div class="mt-2 flex gap-2">
									{#if q.state !== 'verworfen'}
										<button
											class="btn-secondary flex items-center gap-1 px-2 py-1 text-xs"
											onclick={() => retryItem(q.id)}
										>
											<RotateCcw class="size-3.5" /> Nochmal
										</button>
									{/if}
									<button
										class="btn-ghost flex items-center gap-1 px-2 py-1 text-xs"
										onclick={() => removeItem(q.id, q.state !== 'verworfen')}
									>
										<Trash2 class="size-3.5" />
										{q.state === 'verworfen' ? 'Ausblenden' : 'Löschen'}
									</button>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>

			<p class="flex items-start gap-2 px-1 text-xs text-muted">
				<ShieldCheck class="mt-0.5 size-4 shrink-0" />
				Aufgenommen wird nur, wenn jemand verbunden ist. Jedes Video zeigt beide Bahnen und ist 3 Tage
				lang für die beim Start verbundenen Personen und ihre Coaches sichtbar.
			</p>
		</aside>
	</div>
</div>
