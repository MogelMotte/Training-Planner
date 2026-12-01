<script lang="ts">
	/**
	 * Interaktive Wandkarte: Griffe, Tritte, Standflächen (und Buzzer) antippen,
	 * um Notizen genau zu dieser Stelle zu sehen oder zu schreiben.
	 * Stellen mit Notizen bekommen eine Zahl.
	 */
	import { MAP_HEIGHT, MAP_WIDTH, WALL_VIEWS, type Spot, type WallView } from '#lib/wall.ts';

	let {
		view,
		counts = {},
		selected = $bindable(null)
	}: { view: WallView; counts?: Record<string, number>; selected?: string | null } = $props();

	const spots = $derived(WALL_VIEWS[view].spots);
	// Zeichenreihenfolge: Flächen unten, dann Tritte, dann Griffe
	const ORDER = { stand: 0, buzzer: 0, foot: 1, hold: 2 } as const;
	const sorted = $derived([...spots].sort((a, b) => ORDER[a.kind] - ORDER[b.kind]));

	// Speed-Griff: vier Spitzen, eine davon mit rundem Ende
	const HOLD =
		'M0,-8.5 C1.8,-3 3,-1.8 8.5,0 C3,1.8 1.8,3 0,8.5 C-1.8,3 -3,1.8 -8.5,0 C-3,-1.8 -1.8,-3 0,-8.5Z';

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
	viewBox="-2 -2 {MAP_WIDTH + 4} {MAP_HEIGHT + 4}"
	class="mx-auto block w-full max-w-sm touch-manipulation select-none"
	style="max-height: 72dvh"
	role="group"
	aria-label="Wandkarte"
>
	<defs>
		<pattern id="wall-dots" width="5.45" height="5.45" patternUnits="userSpaceOnUse">
			<circle cx="2.7" cy="2.7" r="0.45" fill="var(--muted)" opacity="0.55" />
		</pattern>
	</defs>
	<rect
		x="0"
		y="0"
		width={MAP_WIDTH}
		height={MAP_HEIGHT}
		rx="6"
		fill="var(--surface-2)"
		stroke="var(--border)"
		stroke-width="0.4"
	/>
	<rect x="0" y="0" width={MAP_WIDTH} height={MAP_HEIGHT} rx="6" fill="url(#wall-dots)" />

	{#each sorted as s (s.id)}
		{@const active = selected === s.id}
		{@const n = counts[s.id] ?? 0}
		<g
			role="button"
			tabindex="0"
			aria-label="{s.label}{n ? `, ${n} Notiz${n === 1 ? '' : 'en'}` : ''}"
			aria-pressed={active}
			class="cursor-pointer outline-none"
			onclick={() => select(s)}
			onkeydown={(e) => key(e, s)}
		>
			{#if s.kind === 'stand' || s.kind === 'buzzer'}
				<rect
					x={s.x - s.w! / 2}
					y={s.y - s.h! / 2}
					width={s.w}
					height={s.h}
					rx={s.kind === 'buzzer' ? 2 : 4}
					transform="rotate({s.rot ?? 0} {s.x} {s.y})"
					fill={active
						? 'color-mix(in srgb, var(--accent) 30%, transparent)'
						: s.kind === 'buzzer'
							? 'var(--surface)'
							: 'color-mix(in srgb, var(--muted) 22%, transparent)'}
					stroke={active ? 'var(--accent)' : 'var(--muted)'}
					stroke-width={active ? 0.9 : 0.4}
					stroke-dasharray={s.kind === 'stand' && !active ? '1.5 1.2' : undefined}
				/>
				{#if s.kind === 'buzzer'}
					<text
						x={s.x}
						y={s.y + 1.3}
						text-anchor="middle"
						font-size="3.6"
						font-weight="700"
						fill="var(--muted)"
					>
						Buzzer
					</text>
				{/if}
			{:else if s.kind === 'foot'}
				<!-- größere unsichtbare Tippfläche -->
				<circle cx={s.x} cy={s.y} r="5" fill="transparent" />
				<ellipse
					cx={s.x}
					cy={s.y}
					rx="2.2"
					ry="1.9"
					transform="rotate(-20 {s.x} {s.y})"
					fill={active ? 'var(--accent)' : 'var(--muted)'}
					opacity={active ? 1 : 0.75}
				/>
			{:else}
				<circle cx={s.x} cy={s.y} r="8" fill="transparent" />
				<g transform="translate({s.x} {s.y}) rotate({s.rot ?? 0})">
					<path
						d={HOLD}
						fill={active ? 'var(--accent)' : 'var(--muted)'}
						opacity={active ? 1 : 0.8}
						stroke={active ? 'var(--accent)' : 'none'}
						stroke-width="0.6"
					/>
					<circle cx="7.2" cy="0" r="1.6" fill={active ? 'var(--accent)' : 'var(--muted)'} />
				</g>
			{/if}

			{#if n}
				<circle
					cx={s.x + (s.kind === 'hold' ? 6 : 4)}
					cy={s.y - (s.kind === 'hold' ? 6 : 4)}
					r="3"
					fill="var(--accent)"
					stroke="var(--surface)"
					stroke-width="0.6"
				/>
				<text
					x={s.x + (s.kind === 'hold' ? 6 : 4)}
					y={s.y - (s.kind === 'hold' ? 6 : 4) + 1.2}
					text-anchor="middle"
					font-size="3.4"
					font-weight="800"
					fill="var(--accent-contrast)"
				>
					{n}
				</text>
			{/if}
		</g>
	{/each}
</svg>
