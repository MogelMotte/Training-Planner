<script lang="ts">
	/**
	 * Video vor dem Hochladen zuschneiden: Vorschau mit Play/Pause und eine Bildleiste
	 * mit zwei Griffen für Anfang und Ende. Alles läuft im Browser.
	 */
	import { Pause, Play, RotateCcw, Scissors } from '@lucide/svelte';
	import { onDestroy, onMount } from 'svelte';
	import type { Trim } from '#lib/video/process.ts';

	let {
		file,
		onconfirm,
		oncancel
	}: {
		file: File;
		onconfirm: (trim: Trim | null) => void;
		oncancel: () => void;
	} = $props();

	const MIN_LENGTH = 0.3;
	const STEP = 0.05;

	// svelte-ignore state_referenced_locally
	const url = URL.createObjectURL(file);
	let video = $state<HTMLVideoElement | null>(null);
	let track = $state<HTMLDivElement | null>(null);
	let duration = $state(0);
	let start = $state(0);
	let end = $state(0);
	let current = $state(0);
	let playing = $state(false);
	let frames = $state<string[]>([]);
	let ratio = $state(9 / 16);
	let dragging = $state<'start' | 'end' | 'head' | null>(null);

	// Genaues Standbild beim Ziehen (direkt aus der Datei dekodiert – klappt auch auf dem iPhone,
	// wo ein pausiertes <video> beim schnellen Springen oft hängen bleibt)
	type Reader = NonNullable<
		Awaited<ReturnType<typeof import('#lib/video/process.ts').frameReader>>
	>;
	let reader: Reader | null = null;
	let canvas = $state<HTMLCanvasElement | null>(null);
	let root = $state<HTMLDivElement | null>(null);
	let showFrame = $state(false);
	/** Welche Stelle gerade gezeigt wird (Anzeige oben im Bild) */
	let marker = $state<'start' | 'end' | null>(null);
	let frameBusy = false;
	let frameWanted: number | null = null;
	let seekWanted: number | null = null;

	async function drawFrame(t: number) {
		frameWanted = t;
		if (frameBusy || !reader) return;
		frameBusy = true;
		try {
			while (frameWanted !== null) {
				const want = frameWanted;
				frameWanted = null;
				const frame = await reader.get(want);
				if (frame && canvas) {
					canvas.width = frame.width;
					canvas.height = frame.height;
					canvas.getContext('2d')?.drawImage(frame, 0, 0);
					showFrame = true;
				}
			}
		} catch {
			// dann bleibt es beim normalen Video
		} finally {
			frameBusy = false;
		}
	}

	/** Video springen lassen, aber nie mehrere Sprünge gleichzeitig (sonst hängt Safari). */
	function seekVideo(t: number) {
		if (!video) return;
		if (video.seeking) seekWanted = t;
		else video.currentTime = t;
	}

	function onSeeked() {
		if (video && seekWanted !== null) {
			const t = seekWanted;
			seekWanted = null;
			video.currentTime = t;
		}
	}

	const pct = (t: number) => (duration ? (t / duration) * 100 : 0);
	const length = $derived(Math.max(0, end - start));
	const changed = $derived(duration > 0 && (start > 0.05 || end < duration - 0.05));

	function fmt(sec: number) {
		const m = Math.floor(sec / 60);
		const s = sec - m * 60;
		return `${m}:${s.toFixed(1).padStart(4, '0')}`;
	}

	function onMeta() {
		if (!video) return;
		const d = Number.isFinite(video.duration) ? video.duration : 0;
		duration = d;
		end = d;
		if (video.videoWidth && video.videoHeight) ratio = video.videoWidth / video.videoHeight;
	}

	function onTime() {
		if (!video) return;
		current = video.currentTime;
		// Auswahl in Schleife abspielen
		if (playing && video.currentTime >= end) video.currentTime = start;
	}

	function togglePlay() {
		if (!video) return;
		if (playing) {
			video.pause();
		} else {
			if (video.currentTime < start || video.currentTime >= end - 0.05) video.currentTime = start;
			showFrame = false;
			marker = null;
			void video.play();
		}
	}

	function seek(t: number) {
		const clamped = Math.min(Math.max(t, 0), duration);
		current = clamped;
		seekVideo(clamped);
		void drawFrame(clamped);
	}

	function timeAt(clientX: number) {
		if (!track) return 0;
		const r = track.getBoundingClientRect();
		return Math.min(Math.max((clientX - r.left) / r.width, 0), 1) * duration;
	}

	function setStart(t: number) {
		start = Math.min(Math.max(0, t), end - MIN_LENGTH);
		marker = 'start';
		seek(start);
	}

	function setEnd(t: number) {
		end = Math.max(Math.min(duration, t), start + MIN_LENGTH);
		marker = 'end';
		seek(end);
	}

	function down(e: PointerEvent, which: 'start' | 'end' | 'head') {
		e.preventDefault();
		e.stopPropagation();
		video?.pause();
		dragging = which;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function move(e: PointerEvent) {
		if (!dragging) return;
		const t = timeAt(e.clientX);
		if (dragging === 'start') setStart(t);
		else if (dragging === 'end') setEnd(t);
		else {
			marker = null;
			seek(Math.min(Math.max(t, start), end));
		}
	}

	function up() {
		dragging = null;
	}

	function trackDown(e: PointerEvent) {
		// Tippen auf die Leiste springt dorthin (innerhalb der Auswahl)
		video?.pause();
		marker = null;
		seek(Math.min(Math.max(timeAt(e.clientX), start), end));
	}

	function key(e: KeyboardEvent, which: 'start' | 'end') {
		const d = e.key === 'ArrowLeft' ? -STEP : e.key === 'ArrowRight' ? STEP : 0;
		if (!d) return;
		e.preventDefault();
		if (which === 'start') setStart(start + d * (e.shiftKey ? 10 : 1));
		else setEnd(end + d * (e.shiftKey ? 10 : 1));
	}

	function reset() {
		start = 0;
		end = duration;
		marker = null;
		seek(0);
	}

	onMount(async () => {
		// Vorschau und Leiste gemeinsam ins Bild holen
		root?.scrollIntoView({ behavior: 'smooth', block: 'start' });
		const { filmstrip, frameReader } = await import('#lib/video/process.ts');
		reader = await frameReader(file);
		frames = await filmstrip(file, 10);
	});

	onDestroy(() => {
		reader?.dispose();
		URL.revokeObjectURL(url);
		for (const f of frames) URL.revokeObjectURL(f);
	});
</script>

<div class="flex scroll-mt-20 flex-col gap-3" bind:this={root}>
	<div class="flex items-center justify-between gap-2">
		<h3 class="flex items-center gap-2 font-bold"><Scissors class="size-4" /> Zuschneiden</h3>
		{#if changed}
			<button type="button" class="btn-ghost min-h-8 px-2 text-xs" onclick={reset}>
				<RotateCcw class="size-3.5" /> Zurücksetzen
			</button>
		{/if}
	</div>

	<!-- Vorschau -->
	<div class="relative overflow-hidden rounded-2xl bg-black">
		<!-- svelte-ignore a11y_media_has_caption -->
		<video
			bind:this={video}
			src={url}
			class="mx-auto block max-h-[42dvh]"
			style="aspect-ratio: {ratio}; width: min(100%, calc(42dvh * {ratio}));"
			playsinline
			preload="auto"
			onloadedmetadata={onMeta}
			ontimeupdate={onTime}
			onseeked={onSeeked}
			onplay={() => (playing = true)}
			onpause={() => (playing = false)}
			onclick={togglePlay}
		></video>
		<!-- Standbild an der Griffposition -->
		<canvas
			bind:this={canvas}
			class="pointer-events-none absolute inset-0 size-full object-contain {showFrame
				? ''
				: 'invisible'}"
		></canvas>
		{#if marker}
			<span
				class="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-xs font-bold text-accent-contrast shadow-lg"
			>
				{marker === 'start' ? 'Anfang' : 'Ende'}
				<span class="time font-semibold">{fmt(marker === 'start' ? start : end)}</span>
			</span>
		{/if}
		<button
			type="button"
			class="absolute bottom-3 left-3 grid size-11 place-items-center rounded-full bg-white/90 text-black shadow-lg"
			aria-label={playing ? 'Pause' : 'Auswahl abspielen'}
			onclick={togglePlay}
		>
			{#if playing}<Pause class="size-5" fill="currentColor" />{:else}<Play
					class="ml-0.5 size-5"
					fill="currentColor"
				/>{/if}
		</button>
		<span
			class="time absolute right-3 bottom-3 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white backdrop-blur"
		>
			{fmt(current)}
		</span>
	</div>

	<!-- Leiste mit Griffen -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div
		bind:this={track}
		class="relative h-16 touch-none overflow-hidden rounded-xl bg-neutral-800 select-none"
		onpointerdown={trackDown}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
	>
		<div class="absolute inset-0 flex">
			{#each frames as f, i (i)}
				<img src={f} alt="" class="h-full min-w-0 flex-1 object-cover" draggable="false" />
			{/each}
		</div>
		<!-- abgedunkelt außerhalb der Auswahl -->
		<div class="absolute inset-y-0 left-0 bg-black/65" style="width: {pct(start)}%"></div>
		<div class="absolute inset-y-0 right-0 bg-black/65" style="width: {100 - pct(end)}%"></div>
		<!-- Auswahlrahmen -->
		<div
			class="pointer-events-none absolute inset-y-0 rounded-lg border-y-[3px] border-accent"
			style="left: {pct(start)}%; right: {100 - pct(end)}%"
		></div>
		<!-- Abspielposition -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="absolute inset-y-1 w-1 -translate-x-1/2 cursor-ew-resize rounded-full bg-white shadow"
			style="left: {pct(current)}%"
			onpointerdown={(e) => down(e, 'head')}
		></div>
		<!-- Griffe -->
		<div
			role="slider"
			tabindex="0"
			aria-label="Anfang"
			aria-valuemin={0}
			aria-valuemax={Math.round(duration * 10) / 10}
			aria-valuenow={Math.round(start * 10) / 10}
			class="absolute inset-y-0 grid w-5 cursor-ew-resize place-items-center rounded-l-lg bg-accent focus-visible:outline-2 focus-visible:outline-white"
			style="left: {pct(start)}%"
			onpointerdown={(e) => down(e, 'start')}
			onkeydown={(e) => key(e, 'start')}
		>
			<span class="h-6 w-1 rounded-full bg-accent-contrast/70"></span>
		</div>
		<div
			role="slider"
			tabindex="0"
			aria-label="Ende"
			aria-valuemin={0}
			aria-valuemax={Math.round(duration * 10) / 10}
			aria-valuenow={Math.round(end * 10) / 10}
			class="absolute inset-y-0 grid w-5 -translate-x-full cursor-ew-resize place-items-center rounded-r-lg bg-accent focus-visible:outline-2 focus-visible:outline-white"
			style="left: {pct(end)}%"
			onpointerdown={(e) => down(e, 'end')}
			onkeydown={(e) => key(e, 'end')}
		>
			<span class="h-6 w-1 rounded-full bg-accent-contrast/70"></span>
		</div>
	</div>

	<div class="time flex items-center justify-between text-xs text-muted">
		<span>{fmt(start)}</span>
		<span class="font-semibold text-text">Länge {fmt(length)}</span>
		<span>{fmt(end)}</span>
	</div>

	<div class="grid grid-cols-2 gap-2">
		<button type="button" class="btn-secondary" onclick={oncancel}>Abbrechen</button>
		<button
			type="button"
			class="btn-primary"
			onclick={() => {
				video?.pause();
				onconfirm(changed ? { start, end } : null);
			}}
		>
			{changed ? 'Zuschneiden & hochladen' : 'Hochladen'}
		</button>
	</div>
</div>
