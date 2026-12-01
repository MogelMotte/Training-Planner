<script lang="ts">
	/**
	 * Interaktive Wandkarte (maßstabsgetreu nach IFSC-Plan): Griffe, Tritte, Standflächen
	 * und Buzzer antippen, um Notizen genau zu dieser Stelle zu sehen oder zu schreiben.
	 * Stellen mit Notizen bekommen eine Zahl.
	 */
	import { HOLES, PANEL, SPOTS, VIEWS, type Spot, type WallNotePart } from '#lib/wall.ts';

	let {
		view,
		counts = {},
		selected = $bindable(null)
	}: { view: WallNotePart; counts?: Record<string, number>; selected?: string | null } = $props();

	const v = $derived(VIEWS[view]);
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

	// IFSC-Speedgriff: Spitze in Richtung +x (Ausrichtung laut Plan), rundes Ende gegenüber
	const HOLD =
		'M190,0 C70,18 40,35 -5,118 C-25,45 -55,32 -112,26 A34,34 0 1 1 -112,-26 C-55,-32 -25,-45 -5,-118 C40,-35 70,-18 190,0 Z';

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
	style="max-height: 72dvh"
	role="group"
	aria-label="Wandkarte"
>
	<rect
		x={v.x}
		y="0"
		width={v.width}
		{height}
		rx="80"
		fill="var(--surface-2)"
		stroke="var(--border)"
		stroke-width="8"
	/>

	<!-- Panelgrenzen und Lochraster -->
	<line
		x1={PANEL}
		x2={PANEL}
		y1="0"
		y2={height}
		stroke="var(--border)"
		stroke-width="10"
		opacity="0.7"
	/>
	{#each panelRows as py (py)}
		<line
			x1={v.x}
			x2={v.x + v.width}
			y1={Y(py)}
			y2={Y(py)}
			stroke="var(--border)"
			stroke-width="8"
			opacity="0.7"
		/>
	{/each}
	{#each holes as h (`${h.x}-${h.y}`)}
		<circle cx={h.x} cy={Y(h.y)} r="11" fill="var(--muted)" opacity="0.45" />
	{/each}
	{#each panelLabels as i (i)}
		<text
			x={v.x + 40}
			y={Y(i * PANEL) - 40}
			font-size="80"
			font-weight="600"
			fill="var(--muted)"
			opacity="0.7"
		>
			SN{i + 1}
		</text>
		<text
			x={v.x + v.width - 40}
			y={Y(i * PANEL) - 40}
			text-anchor="end"
			font-size="80"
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
					stroke-width={active ? 20 : 9}
					stroke-dasharray={s.kind === 'stand' && !active ? '36 28' : undefined}
				/>
				{#if s.kind === 'buzzer'}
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
				<circle cx={s.x} {cy} r="130" fill="transparent" />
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
				<circle cx={s.x} {cy} r="210" fill="transparent" />
				<path
					d={HOLD}
					transform="translate({s.x} {cy}) rotate({s.rot})"
					fill={active ? 'var(--accent)' : 'var(--muted)'}
					opacity={active ? 1 : 0.85}
					stroke={active ? 'var(--text)' : 'none'}
					stroke-width="10"
				/>
			{/if}

			{#if n}
				{@const bx = s.x + (s.kind === 'hold' ? 150 : 95)}
				{@const by = cy - (s.kind === 'hold' ? 150 : 95)}
				<circle
					cx={bx}
					cy={by}
					r="68"
					fill="var(--accent)"
					stroke="var(--surface)"
					stroke-width="14"
				/>
				<text
					x={bx}
					y={by + 30}
					text-anchor="middle"
					font-size="86"
					font-weight="800"
					fill="var(--accent-contrast)"
				>
					{n}
				</text>
			{/if}
		</g>
	{/each}
</svg>
