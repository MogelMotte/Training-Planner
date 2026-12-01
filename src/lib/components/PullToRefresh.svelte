<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import { RefreshCw } from '@lucide/svelte';

	/**
	 * „Zum Aktualisieren nach unten ziehen“ (wie in Apps): ganz oben auf der Seite nach unten ziehen
	 * und loslassen, sobald der Pfeil sich gedreht hat.
	 */
	let { onRefresh, children }: { onRefresh: () => Promise<unknown>; children: Snippet } = $props();

	const THRESHOLD = 70;
	const MAX = 110;
	let pull = $state(0);
	let refreshing = $state(false);
	let startY: number | null = null;
	let startX = 0;
	let dragging = $state(false);

	const ready = $derived(pull >= THRESHOLD);

	onMount(() => {
		// eigenes Aktualisieren statt dem des Browsers (sonst doppelt)
		const html = document.documentElement;
		const before = html.style.overscrollBehaviorY;
		html.style.overscrollBehaviorY = 'contain';

		const onStart = (e: TouchEvent) => {
			if (refreshing || window.scrollY > 0 || e.touches.length !== 1) return;
			startY = e.touches[0].clientY;
			startX = e.touches[0].clientX;
			dragging = true;
		};
		const onMove = (e: TouchEvent) => {
			if (startY === null) return;
			const dy = e.touches[0].clientY - startY;
			const dx = Math.abs(e.touches[0].clientX - startX);
			// seitliches Wischen (z. B. Karte ausblenden) nicht stören
			if (dy <= 0 || dx > dy || window.scrollY > 0) {
				pull = 0;
				if (dx > dy) {
					startY = null;
					dragging = false;
				}
				return;
			}
			pull = Math.min(MAX, dy * 0.5);
			if (e.cancelable) e.preventDefault();
		};
		const finish = async () => {
			if (startY === null) return;
			startY = null;
			dragging = false;
			if (pull >= THRESHOLD) {
				refreshing = true;
				pull = THRESHOLD;
				try {
					await onRefresh();
				} finally {
					refreshing = false;
					pull = 0;
				}
			} else pull = 0;
		};
		const onEnd = () => void finish();
		window.addEventListener('touchstart', onStart, { passive: true });
		window.addEventListener('touchmove', onMove, { passive: false });
		window.addEventListener('touchend', onEnd);
		window.addEventListener('touchcancel', onEnd);
		return () => {
			html.style.overscrollBehaviorY = before;
			window.removeEventListener('touchstart', onStart);
			window.removeEventListener('touchmove', onMove);
			window.removeEventListener('touchend', onEnd);
			window.removeEventListener('touchcancel', onEnd);
		};
	});
</script>

<div
	class="pointer-events-none flex h-0 justify-center overflow-visible"
	aria-hidden={!refreshing}
	aria-live="polite"
>
	<div
		class="z-10 grid size-10 place-items-center rounded-full border border-border bg-surface shadow-lg transition-opacity"
		style="transform: translateY({pull - 44}px); opacity: {Math.min(1, pull / 40)}"
	>
		<RefreshCw
			class="size-5 {ready ? 'text-accent' : 'text-muted'} {refreshing ? 'animate-spin' : ''}"
			style="transform: rotate({refreshing ? 0 : pull * 3}deg)"
		/>
		{#if refreshing}<span class="sr-only">Wird aktualisiert …</span>{/if}
	</div>
</div>
<div
	style="transform: {pull ? `translateY(${pull}px)` : 'none'}; transition: {dragging
		? 'none'
		: 'transform 0.2s'}"
>
	{@render children()}
</div>
