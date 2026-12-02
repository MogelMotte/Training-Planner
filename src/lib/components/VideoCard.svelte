<script lang="ts">
	/**
	 * Video-Kachel im Hochformat (die meisten Speed-Videos sind hochkant):
	 * Vorschaubild füllt die ganze Kachel, Zeit und Reaktion liegen direkt auf dem Bild.
	 */
	import { Play, Video, X } from '@lucide/svelte';
	import { isSection, SECTIONS } from '#lib/parts.ts';
	import { assistColor, formatMs, runResultLabel } from '#lib/runs.ts';
	import type { RunInfo } from '#lib/video/labels.ts';
	import { formatDuration } from '#lib/video/limits.ts';

	let {
		id,
		hasThumb,
		durationMs,
		title,
		meta = null,
		run = null,
		part = null,
		highlight = false,
		editing = false,
		canDelete = false,
		onLongPress,
		onDelete
	}: {
		id: string;
		hasThumb: boolean;
		durationMs: number | null;
		title: string;
		meta?: string | null;
		run?: RunInfo | null;
		/** Part statt Run: Bereich und optionale Zeit */
		part?: { number: number; section: string; timeMs: number | null } | null;
		highlight?: boolean;
		/** Löschen-Modus (Kacheln wackeln, × zum Löschen) */
		editing?: boolean;
		canDelete?: boolean;
		/** lange gedrückt → Löschen-Modus starten */
		onLongPress?: () => void;
		onDelete?: () => void;
	} = $props();

	// Langes Drücken erkennen (ca. 0,5 s, ohne zu verschieben)
	const LONG_PRESS_MS = 500;
	let pressTimer: ReturnType<typeof setTimeout> | null = null;
	let pressStart: { x: number; y: number } | null = null;
	let suppressClick = false;

	function pressDown(e: PointerEvent) {
		if (!onLongPress || (e.pointerType === 'mouse' && e.button !== 0)) return;
		pressStart = { x: e.clientX, y: e.clientY };
		pressTimer = setTimeout(() => {
			pressTimer = null;
			suppressClick = true;
			navigator.vibrate?.(15);
			onLongPress?.();
		}, LONG_PRESS_MS);
	}
	function pressMove(e: PointerEvent) {
		if (pressStart && Math.hypot(e.clientX - pressStart.x, e.clientY - pressStart.y) > 10)
			pressCancel();
	}
	function pressCancel() {
		if (pressTimer) clearTimeout(pressTimer);
		pressTimer = null;
		pressStart = null;
	}
	function onClick(e: MouseEvent) {
		// im Löschen-Modus bzw. direkt nach dem langen Drücken nicht das Video öffnen
		if (editing || suppressClick) {
			e.preventDefault();
			suppressClick = false;
		}
	}

	const partStyle = $derived(part && isSection(part.section) ? SECTIONS[part.section] : null);
	const result = $derived(
		part
			? part.timeMs !== null
				? { text: formatMs(part.timeMs), cls: 'text-white' }
				: null
			: !run
				? null
				: run.status === 'valid'
					? { text: formatMs(run.timeMs), cls: 'text-white' }
					: {
							text: runResultLabel(run.status, run.timeMs),
							cls:
								run.status === 'fall'
									? 'text-amber-300'
									: run.status === 'false_start'
										? 'text-red-300'
										: 'text-white/70'
						}
	);
</script>

<div
	class="relative {editing && canDelete ? 'wiggle' : ''}"
	style={editing ? `animation-delay: -${(id.charCodeAt(0) % 5) * 0.06}s` : ''}
>
	{#if editing && canDelete}
		<button
			type="button"
			class="absolute top-1.5 left-1.5 z-10 grid size-8 place-items-center rounded-full bg-black/75 text-white shadow-lg ring-2 ring-white/80 backdrop-blur"
			aria-label="Video löschen"
			onclick={(e) => {
				e.stopPropagation();
				onDelete?.();
			}}
		>
			<X class="size-4" strokeWidth={3} />
		</button>
	{/if}
	<a
		href="/videos/{id}"
		draggable="false"
		onclick={onClick}
		oncontextmenu={(e) => e.preventDefault()}
		onpointerdown={pressDown}
		onpointermove={pressMove}
		onpointerup={pressCancel}
		onpointercancel={pressCancel}
		onpointerleave={pressCancel}
		class="no-callout group relative block aspect-[4/5] overflow-hidden rounded-2xl {editing &&
		!canDelete
			? 'opacity-50'
			: ''} bg-neutral-900 shadow-sm ring-1 ring-black/5 transition hover:shadow-lg focus-visible:ring-2 focus-visible:ring-accent dark:ring-white/5 {highlight
			? 'ring-2! ring-accent!'
			: ''}"
	>
		{#if hasThumb}
			<img
				src="/api/videos/{id}/bild"
				alt=""
				loading="lazy"
				draggable="false"
				class="pointer-events-none absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-[1.04]"
			/>
		{:else}
			<span
				class="absolute inset-0 grid place-items-center bg-gradient-to-br from-neutral-800 to-neutral-950 text-white/25"
			>
				<Video class="size-10" />
			</span>
		{/if}

		<!-- oben: Run-Nummer und Dauer -->
		<span class="absolute inset-x-0 top-0 flex items-start justify-between p-2">
			{#if part}
				<span
					class="rounded-full px-2 py-0.5 text-[11px] font-bold text-white shadow"
					style="background-color: {partStyle?.color ?? '#64748b'}"
				>
					Part · {partStyle?.label ?? part.section}
				</span>
			{:else if run}
				<span
					class="rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur"
				>
					Run {run.number}
				</span>
			{:else}
				<span></span>
			{/if}
			{#if durationMs}
				<span
					class="time rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white/90 backdrop-blur"
				>
					{formatDuration(durationMs)}
				</span>
			{/if}
		</span>

		<!-- Play-Symbol beim Drüberfahren -->
		<span
			class="absolute inset-0 grid place-items-center opacity-0 transition group-hover:opacity-100"
		>
			<span class="grid size-12 place-items-center rounded-full bg-white/90 text-black shadow-lg">
				<Play class="ml-0.5 size-5" fill="currentColor" />
			</span>
		</span>

		<!-- unten: Ergebnis und Name -->
		<span
			class="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2.5 pt-10"
		>
			{#if result}
				<span class="flex items-baseline gap-2">
					<span class="time text-xl leading-none font-extrabold {result.cls}">{result.text}</span>
					{#if run?.reactionMs != null}
						<span class="time text-xs text-white/70">RT {formatMs(run.reactionMs)}</span>
					{/if}
					{#if run?.assistKg != null}
						<span
							class="time rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
							style="background-color: {assistColor(run.assistKg)}"
							title="Mit Entlastung"
						>
							↑{run.assistKg} kg
						</span>
					{/if}
				</span>
			{/if}
			<span class="truncate text-sm font-semibold text-white {highlight ? 'text-accent!' : ''}">
				{title}
			</span>
			{#if meta}<span class="truncate text-xs text-white/60">{meta}</span>{/if}
		</span>
	</a>
</div>
