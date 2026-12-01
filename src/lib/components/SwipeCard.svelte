<script lang="ts">
	import type { Snippet } from 'svelte';
	import { Check, EyeOff } from '@lucide/svelte';

	/**
	 * Karte zum Wischen: nach rechts = behalten, nach links = ausblenden.
	 * Senkrechtes Scrollen bleibt normal möglich.
	 */
	let {
		onLeft,
		onRight,
		leftLabel = 'Ausblenden',
		rightLabel = 'Behalten',
		children
	}: {
		onLeft: () => void;
		onRight: () => void;
		leftLabel?: string;
		rightLabel?: string;
		children: Snippet;
	} = $props();

	let el = $state<HTMLDivElement | null>(null);
	let dx = $state(0);
	let dragging = $state(false);
	let leaving = $state<0 | 1 | -1>(0);
	let start: { x: number; y: number } | null = null;
	let horizontal: boolean | null = null;

	const width = () => el?.offsetWidth ?? 320;
	const threshold = () => Math.min(140, width() * 0.33);

	/** nach einem Wisch den folgenden Klick verschlucken (sonst startet z. B. das Video) */
	let swallowClick = false;

	function down(e: PointerEvent) {
		if (leaving || (e.pointerType === 'mouse' && e.button !== 0)) return;
		// überall auf der Karte wischen – nur nicht aus Eingabefeldern/Auswahllisten heraus
		if ((e.target as HTMLElement).closest('select, input, textarea')) return;
		start = { x: e.clientX, y: e.clientY };
		horizontal = null;
		swallowClick = false;
	}
	function move(e: PointerEvent) {
		if (!start) return;
		const mx = e.clientX - start.x;
		const my = e.clientY - start.y;
		if (horizontal === null) {
			if (Math.abs(mx) < 8 && Math.abs(my) < 8) return;
			horizontal = Math.abs(mx) > Math.abs(my) * 1.2;
			if (!horizontal) {
				start = null;
				return;
			}
			el?.setPointerCapture(e.pointerId);
			dragging = true;
			swallowClick = true;
		}
		dx = mx;
	}
	function up() {
		if (!start) return;
		start = null;
		dragging = false;
		if (Math.abs(dx) >= threshold()) {
			const dir = dx > 0 ? 1 : -1;
			if (dir < 0) {
				// rausfliegen lassen, dann ausblenden
				leaving = -1;
				dx = -width() * 1.2;
				setTimeout(onLeft, 180);
			} else {
				dx = 0;
				onRight();
			}
		} else dx = 0;
	}

	const progress = $derived(Math.min(1, Math.abs(dx) / threshold()));
</script>

<div class="relative overflow-hidden rounded-2xl">
	<!-- Hintergrund: was beim Loslassen passiert -->
	{#if dx !== 0}
		<div
			class="absolute inset-0 flex items-center px-6 font-bold text-white {dx > 0
				? 'justify-start bg-success'
				: 'justify-end bg-danger'}"
			style="opacity: {0.4 + progress * 0.6}"
		>
			{#if dx > 0}
				<span class="flex items-center gap-2"><Check class="size-6" /> {rightLabel}</span>
			{:else}
				<span class="flex items-center gap-2">{leftLabel} <EyeOff class="size-6" /></span>
			{/if}
		</div>
	{/if}
	<div
		bind:this={el}
		class="relative touch-pan-y select-none"
		style="transform: translateX({dx}px); transition: {dragging
			? 'none'
			: 'transform 0.2s ease-out'}"
		onpointerdown={down}
		onpointermove={move}
		onpointerup={up}
		onpointercancel={up}
		onclickcapture={(e) => {
			if (swallowClick) {
				e.preventDefault();
				e.stopPropagation();
				swallowClick = false;
			}
		}}
		ondragstart={(e) => e.preventDefault()}
		role="group"
	>
		{@render children()}
	</div>
</div>
