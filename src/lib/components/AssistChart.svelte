<script lang="ts">
	/**
	 * Läufe mit Entlastung in einem Diagramm mit zwei Kurven:
	 * - Zeit (links, orange): pro Tag der schnellste Lauf mit Entlastung – schneller = weiter oben
	 * - Gewicht (rechts, blau, gestrichelt): mit wie viel Entlastung dieser Lauf war
	 * So sieht man das Verhältnis von Zeit und Gewicht, egal wie viele Gewichte es gibt.
	 */
	import { labelDayMonth, labelShortDate } from '#lib/dates.ts';
	import { formatMs, MAX_ASSIST_KG } from '#lib/runs.ts';

	let { points }: { points: { date: string; kg: number; time_ms: number }[] } = $props();

	const KG_COLOR = '#38bdf8';

	let width = $state(640);
	const W = $derived(Math.max(280, width));
	const H = 240;
	const PAD = { top: 16, right: 44, bottom: 28, left: 48 };

	const minT = $derived(Math.min(...points.map((p) => p.time_ms)));
	const maxT = $derived(Math.max(...points.map((p) => p.time_ms)));
	const span = $derived(Math.max(200, maxT - minT));
	const lo = $derived(minT - span * 0.15);
	const hi = $derived(maxT + span * 0.15);
	// Gewichtsachse: immer ab 0, bis mindestens 20 kg
	const maxKg = $derived(Math.max(MAX_ASSIST_KG, ...points.map((p) => p.kg)));

	const innerW = $derived(W - PAD.left - PAD.right);
	const innerH = H - PAD.top - PAD.bottom;
	const x = (i: number) =>
		points.length === 1 ? PAD.left + innerW / 2 : PAD.left + (i / (points.length - 1)) * innerW;
	// schneller = oben
	const yT = (t: number) => PAD.top + ((t - lo) / (hi - lo)) * innerH;
	// mehr Gewicht = oben
	const yKg = (kg: number) => PAD.top + innerH - (kg / maxKg) * innerH;

	const timeTicks = $derived.by(() => {
		const step = span > 2000 ? 1000 : span > 800 ? 500 : span > 400 ? 200 : 100;
		const out: number[] = [];
		for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t);
		return out;
	});
	const kgTicks = $derived(
		Array.from({ length: Math.floor(maxKg / 5) + 1 }, (_, i) => i * 5).filter((k) => k <= maxKg)
	);

	const timePath = $derived(
		points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${yT(p.time_ms)}`).join(' ')
	);
	const kgPath = $derived(points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${yKg(p.kg)}`).join(' '));
	const kgArea = $derived(
		points.length > 1
			? `${kgPath} L${x(points.length - 1)},${PAD.top + innerH} L${x(0)},${PAD.top + innerH} Z`
			: ''
	);
	const labelEvery = $derived(
		Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(W / 110))))
	);

	let active = $state<number | null>(null);
	let svg = $state<SVGSVGElement | null>(null);

	function onMove(e: PointerEvent) {
		if (!svg || !points.length) return;
		const r = svg.getBoundingClientRect();
		const px = ((e.clientX - r.left) / r.width) * W;
		let best = 0;
		for (let i = 1; i < points.length; i++)
			if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i;
		active = best;
	}
</script>

<div class="mb-2 flex flex-wrap gap-4 text-xs text-muted">
	<span class="flex items-center gap-1.5">
		<span class="h-0.5 w-5 rounded bg-accent"></span> Zeit (links, schneller = oben)
	</span>
	<span class="flex items-center gap-1.5">
		<span class="w-5 border-t-2 border-dashed" style="border-color: {KG_COLOR}"></span>
		Entlastung in kg (rechts)
	</span>
</div>

<div class="relative" bind:clientWidth={width}>
	<svg
		bind:this={svg}
		viewBox="0 0 {W} {H}"
		class="w-full touch-pan-y"
		role="img"
		aria-label="Zeiten mit Entlastung und das jeweilige Gewicht"
		onpointermove={onMove}
		onpointerdown={onMove}
		onpointerleave={() => (active = null)}
	>
		<!-- Raster + linke Achse (Zeit) -->
		{#each timeTicks as t (t)}
			<line
				x1={PAD.left}
				x2={W - PAD.right}
				y1={yT(t)}
				y2={yT(t)}
				stroke="var(--border)"
				stroke-width="1"
			/>
			<text x={PAD.left - 8} y={yT(t) + 4} text-anchor="end" class="time fill-muted text-[11px]">
				{(t / 1000).toFixed(t % 1000 === 0 ? 0 : 1)}
			</text>
		{/each}
		<!-- rechte Achse (kg) -->
		{#each kgTicks as k (k)}
			<text
				x={W - PAD.right + 8}
				y={yKg(k) + 4}
				class="time text-[11px]"
				fill={KG_COLOR}
				opacity="0.85"
			>
				{k}
			</text>
		{/each}
		<text x={W - 4} y={PAD.top - 4} text-anchor="end" class="text-[10px]" fill={KG_COLOR}>kg</text>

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

		<!-- Gewicht: gestrichelt mit leichter Fläche -->
		{#if kgArea}<path d={kgArea} fill={KG_COLOR} opacity="0.08" />{/if}
		{#if points.length > 1}
			<path
				d={kgPath}
				fill="none"
				stroke={KG_COLOR}
				stroke-width="2"
				stroke-dasharray="5 4"
				stroke-linejoin="round"
			/>
		{/if}
		{#each points as p, i (p.date)}
			<circle cx={x(i)} cy={yKg(p.kg)} r="3.5" fill={KG_COLOR} />
		{/each}

		<!-- Zeit: durchgezogen -->
		{#if points.length > 1}
			<path
				d={timePath}
				fill="none"
				stroke="var(--accent)"
				stroke-width="2.5"
				stroke-linejoin="round"
			/>
		{/if}
		{#each points as p, i (p.date)}
			<circle
				cx={x(i)}
				cy={yT(p.time_ms)}
				r={active === i ? 6 : 4}
				fill="var(--surface)"
				stroke="var(--accent)"
				stroke-width="2"
			/>
		{/each}
	</svg>

	{#if active !== null}
		{@const p = points[active]}
		<div
			class="pointer-events-none absolute top-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm shadow-lg"
			style="left: clamp(0px, calc({(x(active) / W) *
				100}% - 64px), calc(100% - 128px)); width: 128px"
		>
			<p class="time text-base font-bold">{formatMs(p.time_ms)} s</p>
			<p class="text-xs text-muted">
				{labelShortDate(p.date)} ·
				<span class="time font-bold" style="color: {KG_COLOR}">↑{p.kg} kg</span>
			</p>
		</div>
	{/if}
</div>
