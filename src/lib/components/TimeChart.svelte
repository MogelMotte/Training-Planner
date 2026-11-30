<script lang="ts">
	import { labelDayMonth, labelShortDate } from '#lib/dates.ts';
	import { formatMs } from '#lib/runs.ts';

	/**
	 * Verlauf der Tagesbestzeiten (eine Linie). Schnellere Zeiten liegen weiter oben.
	 * Hover/Fokus zeigt Datum und Zeit, PB-Tage sind markiert.
	 */
	let { points, pbDates }: { points: { date: string; time_ms: number }[]; pbDates: Set<string> } =
		$props();

	// Breite folgt dem Container, damit die Schrift überall gleich groß bleibt
	let width = $state(640);
	const W = $derived(Math.max(280, width));
	const H = 220;
	const PAD = { top: 16, right: 16, bottom: 28, left: 48 };

	const minT = $derived(Math.min(...points.map((p) => p.time_ms)));
	const maxT = $derived(Math.max(...points.map((p) => p.time_ms)));
	// etwas Luft oben/unten, mindestens 0.2 s Spannweite
	const span = $derived(Math.max(200, maxT - minT));
	const lo = $derived(minT - span * 0.15);
	const hi = $derived(maxT + span * 0.15);

	const x = (i: number) =>
		points.length === 1
			? PAD.left + (W - PAD.left - PAD.right) / 2
			: PAD.left + (i / (points.length - 1)) * (W - PAD.left - PAD.right);
	// schneller = oben
	const y = (t: number) => PAD.top + ((t - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

	const ticks = $derived.by(() => {
		const step = span > 2000 ? 1000 : span > 800 ? 500 : span > 400 ? 200 : 100;
		const out: number[] = [];
		for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t);
		return out;
	});

	const path = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.time_ms)}`).join(' '));
	const labelEvery = $derived(
		Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(W / 110))))
	);

	let active = $state<number | null>(null);
	let svg = $state<SVGSVGElement | null>(null);

	function onMove(e: PointerEvent) {
		if (!svg || !points.length) return;
		const rect = svg.getBoundingClientRect();
		const px = ((e.clientX - rect.left) / rect.width) * W;
		let best = 0;
		for (let i = 1; i < points.length; i++)
			if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
		active = best;
	}
</script>

<div class="relative" bind:clientWidth={width}>
	<svg
		bind:this={svg}
		viewBox="0 0 {W} {H}"
		class="w-full touch-pan-y"
		role="img"
		aria-label="Verlauf der Tagesbestzeiten"
		onpointermove={onMove}
		onpointerdown={onMove}
		onpointerleave={() => (active = null)}
	>
		{#each ticks as t (t)}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={y(t)}
				y2={y(t)}
				stroke="var(--border)"
				stroke-width="1"
			/>
			<text x={PAD.left - 8} y={y(t) + 4} text-anchor="end" class="time fill-muted text-[11px]">
				{(t / 1000).toFixed(t % 1000 === 0 ? 0 : 1)}
			</text>
		{/each}
		{#each points as p, i (p.date)}
			{#if i % labelEvery === 0 || i === points.length - 1}
				<text
					x={x(i)}
					y={H - 8}
					text-anchor={points.length > 1 && i === 0
						? 'start'
						: points.length > 1 && i === points.length - 1
							? 'end'
							: 'middle'}
					class="fill-muted text-[11px]"
				>
					{labelDayMonth(p.date)}
				</text>
			{/if}
		{/each}

		{#if active !== null}
			<line
				x1={x(active)}
				x2={x(active)}
				y1={PAD.top}
				y2={H - PAD.bottom}
				stroke="var(--muted)"
				stroke-width="1"
				stroke-dasharray="3 3"
			/>
		{/if}

		{#if points.length > 1}
			<path d={path} fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" />
		{/if}
		{#each points as p, i (p.date)}
			<circle
				cx={x(i)}
				cy={y(p.time_ms)}
				r={pbDates.has(p.date) ? 6 : 4}
				fill={pbDates.has(p.date) ? 'var(--accent)' : 'var(--surface)'}
				stroke="var(--accent)"
				stroke-width="2"
			/>
		{/each}
		<!-- Tastatur: Fokus pro Punkt -->
		{#each points as p, i (p.date)}
			<circle
				cx={x(i)}
				cy={y(p.time_ms)}
				r="14"
				fill="transparent"
				tabindex="0"
				role="button"
				aria-label="{labelShortDate(p.date)}: {formatMs(p.time_ms)} s"
				onfocus={() => (active = i)}
				onblur={() => (active = null)}
			/>
		{/each}
	</svg>

	{#if active !== null}
		{@const p = points[active]}
		<div
			class="pointer-events-none absolute top-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm shadow-lg"
			style="left: clamp(0px, calc({(x(active) / W) *
				100}% - 60px), calc(100% - 120px)); width: 120px"
		>
			<p class="time text-base font-bold">{formatMs(p.time_ms)} s</p>
			<p class="text-xs text-muted">
				{labelShortDate(p.date)}{pbDates.has(p.date) ? ' · PB' : ''}
			</p>
		</div>
	{/if}
</div>
