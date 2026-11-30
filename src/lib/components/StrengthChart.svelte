<script lang="ts">
	import { labelDayMonth, labelShortDate } from '#lib/dates.ts';

	/**
	 * Verlauf von 1RM (Linie) und Arbeitsgewicht (Punkte) über die Zeit. Höher = oben.
	 * Zwei Serien → Legende; Werte per Hover/Tipp, auch in der Liste darunter.
	 */
	interface Point {
		date: string;
		kg: number;
		label: string;
	}

	let { oneRm, worksets }: { oneRm: Point[]; worksets: Point[] } = $props();

	let width = $state(560);
	const W = $derived(Math.max(260, width));
	const H = 170;
	const PAD = { top: 12, right: 12, bottom: 26, left: 40 };

	const all = $derived([...oneRm, ...worksets]);
	const dates = $derived([...new Set(all.map((p) => p.date))].sort());
	const t = (d: string) => new Date(d + 'T00:00:00Z').getTime();
	const t0 = $derived(t(dates[0]));
	const t1 = $derived(t(dates.at(-1)!));
	const x = (d: string) =>
		t1 === t0
			? PAD.left + (W - PAD.left - PAD.right) / 2
			: PAD.left + ((t(d) - t0) / (t1 - t0)) * (W - PAD.left - PAD.right);

	const minKg = $derived(Math.min(...all.map((p) => p.kg)));
	const maxKg = $derived(Math.max(...all.map((p) => p.kg)));
	const span = $derived(Math.max(10, maxKg - minKg));
	const lo = $derived(Math.max(0, minKg - span * 0.2));
	const hi = $derived(maxKg + span * 0.2);
	const y = (kg: number) => PAD.top + (1 - (kg - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);

	const ticks = $derived.by(() => {
		const step = span > 80 ? 20 : span > 30 ? 10 : 5;
		const out: number[] = [];
		for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) out.push(v);
		return out;
	});
	const sorted1rm = $derived([...oneRm].sort((a, b) => a.date.localeCompare(b.date)));
	const path = $derived(
		sorted1rm.map((p, i) => `${i ? 'L' : 'M'}${x(p.date)},${y(p.kg)}`).join(' ')
	);
	const labelDates = $derived(
		dates.length <= 2 ? dates : [dates[0], dates[Math.floor(dates.length / 2)], dates.at(-1)!]
	);

	let active = $state<{ p: Point; series: string } | null>(null);
</script>

<div class="relative" bind:clientWidth={width}>
	{#if oneRm.length && worksets.length}
		<div class="mb-1 flex gap-4 text-xs text-muted">
			<span class="flex items-center gap-1.5">
				<span class="h-0.5 w-4 rounded bg-accent"></span>1RM
			</span>
			<span class="flex items-center gap-1.5">
				<span class="size-2.5 rounded-full" style="background-color: var(--muted)"
				></span>Arbeitssatz
			</span>
		</div>
	{/if}
	<svg viewBox="0 0 {W} {H}" class="w-full" role="img" aria-label="Verlauf der Kraftwerte">
		{#each ticks as v (v)}
			<line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--border)" />
			<text x={PAD.left - 6} y={y(v) + 4} text-anchor="end" class="time fill-muted text-[11px]">
				{v}
			</text>
		{/each}
		{#each labelDates as d, i (d)}
			<text
				x={x(d)}
				y={H - 8}
				text-anchor={labelDates.length > 1 && i === 0
					? 'start'
					: labelDates.length > 1 && i === labelDates.length - 1
						? 'end'
						: 'middle'}
				class="fill-muted text-[11px]"
			>
				{labelDayMonth(d)}
			</text>
		{/each}
		{#if sorted1rm.length > 1}
			<path d={path} fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" />
		{/if}
		{#each worksets as p, i (i)}
			<circle
				cx={x(p.date)}
				cy={y(p.kg)}
				r="4"
				fill="var(--muted)"
				stroke="var(--surface)"
				stroke-width="2"
			/>
		{/each}
		{#each sorted1rm as p, i (i)}
			<circle
				cx={x(p.date)}
				cy={y(p.kg)}
				r="5"
				fill="var(--accent)"
				stroke="var(--surface)"
				stroke-width="2"
			/>
		{/each}
		<!-- große Trefferflächen für Hover/Tipp/Tastatur -->
		{#each [...sorted1rm.map( (p) => ({ p, series: '1RM' }) ), ...worksets.map( (p) => ({ p, series: 'Arbeitssatz' }) )] as h, i (i)}
			<circle
				cx={x(h.p.date)}
				cy={y(h.p.kg)}
				r="12"
				fill="transparent"
				role="button"
				tabindex="0"
				aria-label="{h.series} {labelShortDate(h.p.date)}: {h.p.label}"
				onpointerenter={() => (active = h)}
				onpointerleave={() => (active = null)}
				onfocus={() => (active = h)}
				onblur={() => (active = null)}
			/>
		{/each}
	</svg>
	{#if active}
		<div
			class="pointer-events-none absolute top-6 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm shadow-lg"
			style="left: clamp(0px, calc({(x(active.p.date) / W) *
				100}% - 70px), calc(100% - 140px)); width: 140px"
		>
			<p class="time font-bold">{active.p.label}</p>
			<p class="text-xs text-muted">{active.series} · {labelShortDate(active.p.date)}</p>
		</div>
	{/if}
</div>
