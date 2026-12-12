<script lang="ts">
	import { onMount } from 'svelte';
	import { Minus, Plus, Radio, Square, ZoomIn } from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';

	interface RemoteState {
		recording: boolean;
		recordingSince: number | null;
		armed: boolean;
		camera: boolean;
		timing: string | null;
		zoom: number | null;
		zoomMin: number | null;
		zoomMax: number | null;
		lanes: { a: boolean; b: boolean };
	}
	interface RemoteStation {
		id: string;
		timingName: string | null;
		state: RemoteState | null;
		online: boolean;
		serverTime: number;
	}

	let stations = $state<RemoteStation[]>([]);
	let error = $state<string | null>(null);
	let busy = $state(false);
	let now = $state(Date.now());
	// Abstand Server-Uhr ↔ eigene Uhr (für den Aufnahme-Timer)
	let offset = 0;
	// eigene Änderungen kurz „festhalten“, bis die Station sie meldet
	let pending = $state<{ zoom?: number; lanes?: { a: boolean; b: boolean }; until: number }>({
		until: 0
	});

	async function load() {
		if (document.hidden) return;
		try {
			const res = await fetch('/api/stationen');
			if (!res.ok) return;
			const body: { stations: RemoteStation[] } = await res.json();
			stations = body.stations;
			if (body.stations[0]) offset = body.stations[0].serverTime - Date.now();
		} catch {
			// offline – nächster Versuch gleich
		}
	}

	async function send(station: RemoteStation, command: string, value?: unknown) {
		busy = true;
		error = null;
		try {
			const res = await fetch(`/api/stationen/${station.id}/befehl`, {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ command, value })
			});
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as { message?: string };
				error = body.message ?? 'Befehl konnte nicht gesendet werden.';
			}
		} catch {
			error = 'Keine Verbindung.';
		} finally {
			busy = false;
		}
	}

	// Zoom: sofort anzeigen, erst nach kurzer Pause senden (spart Anfragen)
	let zoomTimer: ReturnType<typeof setTimeout> | undefined;
	function zoomTo(station: RemoteStation, z: number) {
		const s = station.state;
		if (!s) return;
		const min = s.zoomMin ?? 1;
		const max = Math.min(s.zoomMax ?? 10, 10);
		const v = Math.round(Math.min(max, Math.max(min, z)) * 10) / 10;
		pending = { ...pending, zoom: v, until: Date.now() + 6000 };
		clearTimeout(zoomTimer);
		zoomTimer = setTimeout(() => void send(station, 'zoom', v), 350);
	}

	function toggleLane(station: RemoteStation, lane: 'a' | 'b') {
		const cur = lanesOf(station);
		const next = { ...cur, [lane]: !cur[lane] };
		if (!next.a && !next.b) {
			error = 'Mindestens eine Bahn muss an bleiben.';
			return;
		}
		pending = { ...pending, lanes: next, until: Date.now() + 6000 };
		void send(station, 'lanes', next);
	}

	const fresh = () => pending.until > now;
	const zoomOf = (s: RemoteStation) =>
		(fresh() && pending.zoom !== undefined ? pending.zoom : s.state?.zoom) ?? 1;
	const lanesOf = (s: RemoteStation) =>
		(fresh() && pending.lanes ? pending.lanes : s.state?.lanes) ?? { a: true, b: true };

	const seconds = (s: RemoteState) =>
		s.recordingSince ? Math.max(0, (now + offset - s.recordingSince) / 1000) : 0;

	onMount(() => {
		void load();
		const poll = setInterval(() => void load(), 2000);
		const tick = setInterval(() => (now = Date.now()), 200);
		return () => {
			clearInterval(poll);
			clearInterval(tick);
			clearTimeout(zoomTimer);
		};
	});
</script>

{#each stations as station (station.id)}
	{@const s = station.state}
	<section class="flex flex-col gap-3 card p-4">
		<div class="flex items-center justify-between gap-2">
			<h2 class="flex items-center gap-2 font-bold">
				<Radio class="size-5 text-accent" /> Kamera fernsteuern
			</h2>
			<span class="flex items-center gap-1.5 text-xs text-muted">
				<span class="size-2 rounded-full {station.online ? 'bg-success' : 'bg-muted'}"></span>
				{station.online ? (s?.timing ?? 'Station online') : 'Station offline'}
			</span>
		</div>

		{#if !station.online || !s}
			<p class="text-sm text-muted">
				Die Station meldet sich gerade nicht. Ist die Kamera-Station (App oder Web) geöffnet?
			</p>
		{:else}
			<!-- Aufnahme -->
			<div
				class="flex items-center justify-between gap-3 rounded-xl p-3 {s.recording
					? 'bg-red-600 text-white'
					: 'bg-surface-2'}"
			>
				<div class="flex items-center gap-2 font-semibold">
					{#if s.recording}
						<span class="size-3 animate-pulse rounded-full bg-white"></span>
						Aufnahme · {seconds(s).toFixed(1)} s
					{:else if s.armed}
						<span class="size-3 rounded-full bg-success"></span> Bereit
					{:else}
						<span class="size-3 rounded-full bg-muted"></span>
						{s.camera ? 'Wartet auf Verbundene' : 'Kamera aus'}
					{/if}
				</div>
				<button
					type="button"
					class="flex items-center gap-1.5 rounded-lg bg-white px-3 py-2 text-sm font-bold text-red-600 disabled:opacity-40"
					disabled={!s.recording || busy}
					onclick={() => send(station, 'stop')}
				>
					<Square class="size-4 fill-current" /> Stopp
				</button>
			</div>

			<!-- Zoom -->
			<div class="flex flex-col gap-2">
				<span class="flex items-center gap-2 text-sm font-medium text-muted">
					<ZoomIn class="size-4" /> Zoom · {zoomOf(station).toFixed(1)}×
				</span>
				{#if s.zoom !== null}
					<div class="flex items-center gap-2">
						<button
							type="button"
							class="btn-secondary grid size-11 place-items-center p-0"
							aria-label="Weniger Zoom"
							onclick={() => zoomTo(station, zoomOf(station) - 0.1)}
						>
							<Minus class="size-5" />
						</button>
						<input
							type="range"
							class="flex-1 accent-accent"
							min={s.zoomMin ?? 1}
							max={Math.min(s.zoomMax ?? 10, 10)}
							step="0.1"
							value={zoomOf(station)}
							oninput={(e) => zoomTo(station, Number(e.currentTarget.value))}
						/>
						<button
							type="button"
							class="btn-secondary grid size-11 place-items-center p-0"
							aria-label="Mehr Zoom"
							onclick={() => zoomTo(station, zoomOf(station) + 0.1)}
						>
							<Plus class="size-5" />
						</button>
					</div>
					<div class="flex flex-wrap gap-1.5">
						{#each [s.zoomMin ?? 1, 1, 2, 3].filter((z, i, a) => a.indexOf(z) === i && z <= (s.zoomMax ?? 1) && z >= (s.zoomMin ?? 1)) as z (z)}
							<button
								type="button"
								class="rounded-full px-3 py-1 text-sm font-semibold {Math.abs(zoomOf(station) - z) <
								0.05
									? 'bg-accent text-accent-contrast'
									: 'bg-surface-2'}"
								onclick={() => zoomTo(station, z)}
							>
								{Number(z.toFixed(1))}×
							</button>
						{/each}
					</div>
				{:else}
					<p class="text-xs text-muted">Diese Kamera kann nicht gezoomt werden.</p>
				{/if}
			</div>

			<!-- Bahnen -->
			<div class="flex flex-col gap-2">
				<span class="text-sm font-medium text-muted">Bahnen filmen</span>
				<div class="grid grid-cols-2 gap-2">
					{#each ['a', 'b'] as const as lane (lane)}
						{@const on = lanesOf(station)[lane]}
						<button
							type="button"
							class="rounded-xl py-3 text-sm font-bold transition {on
								? 'bg-accent text-accent-contrast'
								: 'bg-surface-2 text-muted line-through'}"
							onclick={() => toggleLane(station, lane)}
						>
							Bahn {lane.toUpperCase()} · {on ? 'an' : 'aus'}
						</button>
					{/each}
				</div>
				<span class="text-xs text-muted">
					Ausgeschaltete Bahnen werden nicht gefilmt und nicht zugeordnet.
				</span>
			</div>
		{/if}
		<FormError message={error} />
	</section>
{/each}
