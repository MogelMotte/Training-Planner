<script lang="ts">
	/**
	 * Verlauf der Läufe mit Entlastung: pro Gewicht eine eigene Linie (Tagesbestzeit),
	 * Farbe nach Gewicht (wenig = blau, viel = rot). So vergleicht man nur Gleiches mit Gleichem.
	 */
	import { labelDayMonth, labelShortDate } from '#lib/dates.ts';
	import { assistColor, formatMs } from '#lib/runs.ts';

	let { points }: { points: { date: string; kg: number; time_ms: number }[] } = $props();

	let width = $state(640);
	const W = $derived(Math.max(280, width));
	const H = 240;
	const PAD = { top: 16, right: 16, bottom: 28, left: 48 };

	const dates = $derived([...new Set(points.map((p) => p.date))].sort());
	const series = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- wird in $derived neu erzeugt
		const byKg = new Map<number, { date: string; time_ms: number }[]>();
		for (const p of points) byKg.set(p.kg, [...(byKg.get(p.kg) ?? []), p]);
		return [...byKg]
			.sort((a, b) => a[0] - b[0])
			.map(([kg, pts]) => ({ kg, pts: pts.sort((a, b) => a.date.localeCompare(b.date)) }));
	});

	const minT = $derived(Math.min(...points.map((p) => p.time_ms)));
	const maxT = $derived(Math.max(...points.map((p) => p.time_ms)));
	const span = $derived(Math.max(200, maxT - minT));
	const lo = $derived(minT - span * 0.15);
	const hi = $derived(maxT + span * 0.15);

	const x = (date: string) => {
		const i = dates.indexOf(date);
		return dates.length === 1
			? PAD.left + (W - PAD.left - PAD.right) / 2
			: PAD.left + (i / (dates.length - 1)) * (W - PAD.left - PAD.right);
	};
	const y = (t: number) => PAD.top + ((t - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

	const ticks = $derived.by(() => {
		const step = span > 2000 ? 1000 : span > 800 ? 500 : span > 400 ? 200 : 100;
		const out: number[] = [];
		for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t);
		return out;
	});
	const labelEvery = $derived(
		Math.max(1, Math.ceil(dates.length / Math.max(2, Math.floor(W / 110))))
	);

	let active = $state<{ date: string; kg: number; time_ms: number } | null>(null);
	let svg = $state<SVGSVGElement | null>(null);

	function onMove(e: PointerEvent) {
		if (!svg || !points.length) return;
		const r = svg.getBoundingClientRect();
		const px = ((e.clientX - r.left) / r.width) * W;
		const py = ((e.clientY - r.top) / r.height) * H;
		let best = points[0];
		let bestD = Infinity;
		for (const p of points) {
			const d = Math.hypot(x(p.date) - px, (y(p.time_ms) - py) * 0.6);
			if (d < bestD) {
				bestD = d;
				best = p;
			}
		}
		active = best;
	}
</script>

<div class="relative" bind:clientWidth={width}>
	<svg
		bind:this={svg}
		viewBox="0 0 {W} {H}"
		class="w-full touch-pan-y"
		role="img"
		aria-label="Verlauf der Zeiten mit Entlastung"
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
		{#each dates as d, i (d)}
			{#if i % labelEvery === 0 || i === dates.length - 1}
				<text
					x={x(d)}
					y={H - 8}
					text-anchor={dates.length > 1 && i === 0
						? 'start'
						: dates.length > 1 && i === dates.length - 1
							? 'end'
							: 'middle'}
					class="fill-muted text-[11px]"
				>
					{labelDayMonth(d)}
				</text>
			{/if}
		{/each}

		{#each series as s (s.kg)}
			{#if s.pts.length > 1}
				<path
					d={s.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)},${y(p.time_ms)}`).join(' ')}
					fill="none"
					stroke={assistColor(s.kg)}
					stroke-width="2"
					stroke-linejoin="round"
				/>
			{/if}
			{#each s.pts as p (p.date)}
				<circle
					cx={x(p.date)}
					cy={y(p.time_ms)}
					r={active && active.date === p.date && active.kg === s.kg ? 6 : 4}
					fill={assistColor(s.kg)}
					stroke="var(--surface)"
					stroke-width="1.5"
				/>
			{/each}
		{/each}
	</svg>

	{#if active}
		<div
			class="pointer-events-none absolute top-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm shadow-lg"
			style="left: clamp(0px, calc({(x(active.date) / W) *
				100}% - 64px), calc(100% - 128px)); width: 128px"
		>
			<p class="time text-base font-bold">{formatMs(active.time_ms)} s</p>
			<p class="text-xs text-muted">
				{labelShortDate(active.date)} ·
				<span class="font-bold" style="color: {assistColor(active.kg)}">{active.kg} kg</span>
			</p>
		</div>
	{/if}
</div>
