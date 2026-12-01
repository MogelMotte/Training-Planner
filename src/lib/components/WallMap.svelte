<script lang="ts">
	/**
	 * Interaktive Wandkarte (maßstabsgetreu nach IFSC-Plan): Griffe, Tritte, Standflächen
	 * und Buzzer antippen. Die Griffe haben die echte Speedgriff-Form und sind um ihre
	 * Hauptschraube in Richtung des Ausrichtungspunkts gedreht. Stellen mit Notizen
	 * bekommen eine Zahl.
	 */
	import {
		HOLD_BOLT,
		HOLD_OUTLINE,
		HOLD_SCALE,
		HOLD_SCREWS,
		HOLD_TIP_OFFSET,
		HOLES,
		PANEL,
		SPOTS,
		VIEWS,
		type Spot,
		type WallViewKey
	} from '#lib/wall.ts';

	let {
		view,
		counts = {},
		selected = $bindable(null),
		maxHeight = '72dvh'
	}: {
		view: WallViewKey;
		counts?: Record<string, number>;
		selected?: string | null;
		maxHeight?: string;
	} = $props();

	const v = $derived(VIEWS[view]);
	/** Ganze Wand wird viel kleiner dargestellt: Zahlen und Beschriftungen entsprechend größer */
	const k = $derived(view === 'alle' ? 2.6 : 1);
	const height = $derived(v.top - v.bottom);
	/** y (mm von unten) → SVG-y (von oben) */
	const Y = (y: number) => v.top - y;
	const inView = (x: number, y: number, pad = 0) =>
		x >= v.x - pad && x <= v.x + v.width + pad && y >= v.bottom - pad && y <= v.top + pad;

	const holes = $derived(HOLES.filter((h) => inView(h.x, h.y)));
	// Zeichenreihenfolge: Flächen unten, dann Tritte, dann Griffe
	const ORDER = { stand: 0, buzzer: 0, foot: 1, hold: 2 } as const;
	const spots = $derived(
		SPOTS.filter((s) => inView(s.x, s.y, 250)).sort((a, b) => ORDER[a.kind] - ORDER[b.kind])
	);
	const panelRows = $derived(
		Array.from({ length: 11 }, (_, i) => i * PANEL).filter((y) => y > v.bottom && y < v.top)
	);
	const panelLabels = $derived(
		Array.from({ length: 10 }, (_, i) => i).filter(
			(i) => (i + 1) * PANEL > v.bottom + 200 && i * PANEL < v.top - 200
		)
	);

	/** Griff um die Hauptschraube drehen: Spitze zeigt zum Ausrichtungspunkt laut IFSC-Plan */
	const holdTransform = (s: Spot, cy: number) =>
		`translate(${s.x} ${cy}) rotate(${s.rot + HOLD_TIP_OFFSET}) scale(${HOLD_SCALE}) translate(${-HOLD_BOLT.x} ${-HOLD_BOLT.y})`;

	function select(s: Spot) {
		selected = selected === s.id ? null : s.id;
	}

	function key(e: KeyboardEvent, s: Spot) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			select(s);
		}
	}
</script>

<svg
	viewBox="{v.x} 0 {v.width} {height}"
	class="mx-auto block w-full touch-manipulation select-none"
	style="max-height: {maxHeight}"
	role="group"
	aria-label="Wandkarte"
>
	<rect
		x={v.x}
		y="0"
		width={v.width}
		{height}
		rx={80 * k}
		fill="var(--surface-2)"
		stroke="var(--border)"
		stroke-width={8 * k}
	/>

	<!-- Panelgrenzen und Lochraster -->
	<line
		x1={PANEL}
		x2={PANEL}
		y1="0"
		y2={height}
		stroke="var(--border)"
		stroke-width={10 * k}
		opacity="0.7"
	/>
	{#each panelRows as py (py)}
		<line
			x1={v.x}
			x2={v.x + v.width}
			y1={Y(py)}
			y2={Y(py)}
			stroke="var(--border)"
			stroke-width={8 * k}
			opacity="0.7"
		/>
	{/each}
	{#each holes as h (`${h.x}-${h.y}`)}
		<circle cx={h.x} cy={Y(h.y)} r={11 * k} fill="var(--muted)" opacity="0.4" />
	{/each}
	{#each panelLabels as i (i)}
		<text
			x={v.x + 40 * k}
			y={Y(i * PANEL) - 40 * k}
			font-size={80 * k}
			font-weight="600"
			fill="var(--muted)"
			opacity="0.7"
		>
			SN{i + 1}
		</text>
		<text
			x={v.x + v.width - 40 * k}
			y={Y(i * PANEL) - 40 * k}
			text-anchor="end"
			font-size={80 * k}
			font-weight="600"
			fill="var(--muted)"
			opacity="0.7"
		>
			DX{i + 1}
		</text>
	{/each}

	{#each spots as s (s.id)}
		{@const active = selected === s.id}
		{@const n = counts[s.id] ?? 0}
		{@const cy = Y(s.y)}
		<g
			role="button"
			tabindex="0"
			aria-label="{s.label}{s.code ? ` (${s.code})` : ''}{n
				? `, ${n} Notiz${n === 1 ? '' : 'en'}`
				: ''}"
			aria-pressed={active}
			class="cursor-pointer outline-none"
			onclick={() => select(s)}
			onkeydown={(e) => key(e, s)}
		>
			{#if s.kind === 'stand' || s.kind === 'buzzer'}
				<rect
					x={s.x - s.w! / 2}
					y={cy - s.h! / 2}
					width={s.w}
					height={s.h}
					rx={s.kind === 'buzzer' ? 30 : 90}
					transform="rotate({s.rot} {s.x} {cy})"
					fill={active
						? 'color-mix(in srgb, var(--accent) 30%, transparent)'
						: s.kind === 'buzzer'
							? 'var(--surface)'
							: 'color-mix(in srgb, var(--muted) 20%, transparent)'}
					stroke={active ? 'var(--accent)' : 'var(--muted)'}
					stroke-width={(active ? 20 : 9) * k}
					stroke-dasharray={s.kind === 'stand' && !active ? '36 28' : undefined}
				/>
				{#if s.kind === 'buzzer' && view !== 'alle'}
					<text
						x={s.x}
						y={cy + 28}
						text-anchor="middle"
						font-size="80"
						font-weight="700"
						fill="var(--muted)"
					>
						Buzzer
					</text>
				{/if}
			{:else if s.kind === 'foot'}
				<!-- größere unsichtbare Tippfläche -->
				<circle cx={s.x} {cy} r={130 * k} fill="transparent" />
				<ellipse
					cx={s.x}
					{cy}
					rx="62"
					ry="48"
					transform="rotate({s.rot} {s.x} {cy})"
					fill={active ? 'var(--accent)' : 'var(--muted)'}
					opacity={active ? 1 : 0.8}
				/>
			{:else}
				<circle cx={s.x} {cy} r={220 * k} fill="transparent" />
				<g transform={holdTransform(s, cy)}>
					<path
						d={HOLD_OUTLINE}
						fill={active ? 'var(--accent)' : 'var(--muted)'}
						opacity={active ? 1 : 0.85}
						stroke={active ? 'var(--text)' : 'none'}
						stroke-width="2.5"
					/>
					<circle cx={HOLD_BOLT.x} cy={HOLD_BOLT.y} r={HOLD_BOLT.r} fill="var(--surface-2)" />
					{#each HOLD_SCREWS as sc (sc.x)}
						<circle cx={sc.x} cy={sc.y} r="1.6" fill="var(--surface-2)" opacity="0.85" />
					{/each}
				</g>
			{/if}

			{#if n}
				{@const off = (s.kind === 'hold' ? 170 : 95) * k}
				<circle
					cx={s.x + off}
					cy={cy - off}
					r={68 * k}
					fill="var(--accent)"
					stroke="var(--surface)"
					stroke-width={14 * k}
				/>
				<text
					x={s.x + off}
					y={cy - off + 30 * k}
					text-anchor="middle"
					font-size={86 * k}
					font-weight="800"
					fill="var(--accent-contrast)"
				>
					{n}
				</text>
			{/if}
		</g>
	{/each}
</svg>
