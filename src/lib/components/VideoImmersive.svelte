<script lang="ts">
	/**
	 * Vollbild-Videoansicht fürs Handy (wie bei Social-Media-Apps):
	 * Das Video füllt den Bildschirm, Details liegen in einem Panel, das man hoch- und runterziehen kann.
	 */
	import { ArrowLeft, Pause, Play, ScanSearch, Volume2, VolumeX } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	let {
		src,
		poster,
		title,
		subtitle,
		backHref,
		analyseHref,
		peek,
		children
	}: {
		src: string;
		poster?: string;
		title: string;
		subtitle: string;
		backHref: string;
		/** Link zur Videoanalyse (Bild für Bild, Zeichnen, Stoppuhr) */
		analyseHref?: string;
		/** Immer sichtbarer Teil des Panels (z. B. Zeit und Reaktion) */
		peek: Snippet;
		/** Weitere Details, sichtbar wenn das Panel hochgezogen ist */
		children: Snippet;
	} = $props();

	const SPEEDS = [1, 0.5, 0.25];

	let video = $state<HTMLVideoElement | null>(null);
	let peekEl = $state<HTMLDivElement | null>(null);
	let playing = $state(false);
	let muted = $state(false);
	let current = $state(0);
	let duration = $state(0);
	let speed = $state(1);
	let scrubbing = $state(false);

	// Panel: 0 = eingeklappt, 1 = ausgeklappt; beim Ziehen dazwischen
	let open = $state(false);
	let dragY = $state<number | null>(null);
	let startY = 0;
	let startOffset = 0;
	let lastY = 0;
	let lastT = 0;
	let velocity = 0;
	let moved = false;
	let viewport = $state(800);
	let peekHeight = $state(120);

	const expandedHeight = $derived(Math.round(viewport * 0.78));
	/** Wie weit das Panel nach unten verschoben ist (0 = ganz offen). */
	const closedOffset = $derived(Math.max(0, expandedHeight - peekHeight));
	const offset = $derived(dragY ?? (open ? 0 : closedOffset));
	const progress = $derived(closedOffset ? 1 - offset / closedOffset : 1);

	function togglePlay() {
		if (!video) return;
		if (video.paused) void video.play();
		else video.pause();
	}

	function cycleSpeed() {
		speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
		if (video) video.playbackRate = speed;
	}

	function scrubTo(e: PointerEvent) {
		const el = e.currentTarget as HTMLElement;
		const r = el.getBoundingClientRect();
		const t = Math.min(Math.max((e.clientX - r.left) / r.width, 0), 1) * duration;
		if (video && Number.isFinite(t)) video.currentTime = t;
		current = t;
	}

	function sheetDown(e: PointerEvent) {
		startY = e.clientY;
		lastY = e.clientY;
		lastT = performance.now();
		startOffset = offset;
		velocity = 0;
		moved = false;
		dragY = offset;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function sheetMove(e: PointerEvent) {
		if (dragY === null) return;
		const dy = e.clientY - startY;
		if (Math.abs(dy) > 4) moved = true;
		dragY = Math.min(Math.max(startOffset + dy, 0), closedOffset);
		const now = performance.now();
		velocity = (e.clientY - lastY) / Math.max(1, now - lastT);
		lastY = e.clientY;
		lastT = now;
	}

	function sheetUp() {
		if (dragY === null) return;
		if (!moved) open = !open;
		else if (velocity < -0.4) open = true;
		else if (velocity > 0.4) open = false;
		else open = dragY < closedOffset / 2;
		dragY = null;
	}

	function fmt(sec: number) {
		if (!Number.isFinite(sec)) return '0:00';
		const s = Math.floor(sec);
		return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
	}

	$effect(() => {
		if (peekEl) peekHeight = peekEl.offsetHeight;
	});
</script>

<svelte:window bind:innerHeight={viewport} />

<div class="fixed inset-0 z-40 overflow-hidden bg-black text-white">
	<!-- Video füllt den Bildschirm (Hochformat ohne Ränder) -->
	<!-- svelte-ignore a11y_media_has_caption -->
	<video
		bind:this={video}
		{src}
		{poster}
		class="absolute inset-x-0 top-0 w-full object-contain"
		style="height: calc(100% - {peekHeight}px + 1.5rem);"
		playsinline
		preload="metadata"
		bind:muted
		bind:currentTime={current}
		bind:duration
		onplay={() => (playing = true)}
		onpause={() => (playing = false)}
		onclick={togglePlay}
	></video>

	{#if !playing}
		<button
			type="button"
			class="absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-[calc(50%+3rem)] place-items-center rounded-full bg-white/90 text-black shadow-xl"
			aria-label="Abspielen"
			onclick={togglePlay}
		>
			<Play class="ml-1 size-7" fill="currentColor" />
		</button>
	{/if}

	<!-- Kopfzeile -->
	<div
		class="absolute inset-x-0 top-0 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-2 pt-safe pb-8"
	>
		<a
			href={backHref}
			class="grid size-11 place-items-center rounded-full text-white"
			aria-label="Zurück"
		>
			<ArrowLeft class="size-6" />
		</a>
		<div class="min-w-0 flex-1 pt-2">
			<p class="truncate font-extrabold">{title}</p>
			<p class="truncate text-sm text-white/70">{subtitle}</p>
		</div>
		{#if analyseHref}
			<a
				href={analyseHref}
				class="mt-1 mr-1 flex min-h-10 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-bold text-black shadow-lg"
			>
				<ScanSearch class="size-4" /> Analyse
			</a>
		{/if}
	</div>

	<!-- Steuerung direkt über dem Panel -->
	<div
		class="absolute inset-x-0 flex flex-col gap-2 px-4 transition-opacity"
		style="bottom: {peekHeight + 8}px; opacity: {1 - progress};"
	>
		<div class="flex items-center gap-2">
			<button
				type="button"
				class="grid size-10 place-items-center rounded-full bg-black/45 backdrop-blur"
				aria-label={playing ? 'Pause' : 'Abspielen'}
				onclick={togglePlay}
			>
				{#if playing}<Pause class="size-5" fill="currentColor" />{:else}<Play
						class="ml-0.5 size-5"
						fill="currentColor"
					/>{/if}
			</button>
			<span class="time text-xs text-white/80">{fmt(current)} / {fmt(duration)}</span>
			<button
				type="button"
				class="time ml-auto min-h-10 rounded-full bg-black/45 px-3 text-sm font-bold backdrop-blur"
				aria-label="Geschwindigkeit"
				onclick={cycleSpeed}
			>
				{speed}×
			</button>
			<button
				type="button"
				class="grid size-10 place-items-center rounded-full bg-black/45 backdrop-blur"
				aria-label={muted ? 'Ton an' : 'Ton aus'}
				onclick={() => (muted = !muted)}
			>
				{#if muted}<VolumeX class="size-5" />{:else}<Volume2 class="size-5" />{/if}
			</button>
		</div>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="relative h-6 touch-none"
			onpointerdown={(e) => {
				scrubbing = true;
				(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
				scrubTo(e);
			}}
			onpointermove={(e) => scrubbing && scrubTo(e)}
			onpointerup={() => (scrubbing = false)}
			onpointercancel={() => (scrubbing = false)}
		>
			<div class="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/30"></div>
			<div
				class="absolute top-1/2 left-0 h-1 -translate-y-1/2 rounded-full bg-accent"
				style="width: {duration ? (current / duration) * 100 : 0}%"
			></div>
			<div
				class="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
				style="left: {duration ? (current / duration) * 100 : 0}%"
			></div>
		</div>
	</div>

	<!-- Abdunkeln, wenn das Panel offen ist -->
	<button
		type="button"
		class="absolute inset-0 bg-black/50 {progress > 0.02 ? '' : 'pointer-events-none'}"
		style="opacity: {progress};"
		aria-label="Details schließen"
		tabindex={open ? 0 : -1}
		onclick={() => (open = false)}
	></button>

	<!-- Panel zum Hoch- und Runterziehen -->
	<section
		class="absolute inset-x-0 bottom-0 flex flex-col rounded-t-3xl bg-surface text-text shadow-2xl {dragY ===
		null
			? 'transition-transform duration-300 ease-out'
			: ''}"
		style="height: {expandedHeight}px; transform: translateY({offset}px);"
		aria-label="Details"
	>
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			bind:this={peekEl}
			class="shrink-0 cursor-grab touch-none px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] select-none"
			onpointerdown={sheetDown}
			onpointermove={sheetMove}
			onpointerup={sheetUp}
			onpointercancel={sheetUp}
		>
			<div class="mx-auto mb-3 h-1.5 w-10 rounded-full bg-border"></div>
			{@render peek()}
		</div>
		<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-safe">
			<div class="flex flex-col gap-4 pb-6">
				{@render children()}
			</div>
		</div>
	</section>
</div>
