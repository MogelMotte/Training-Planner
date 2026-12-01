<script lang="ts">
	import './layout.css';
	import AppStatus from '#lib/components/AppStatus.svelte';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	// Seite nicht zoomen lassen (wie eine App): Safari-Zoomgeste und Trackpad-/Strg-Zoom am PC.
	// Die Kamera-Vorschau zoomt selbst (eigene Gesten, nicht die Seite).
	onMount(() => {
		const stop = (e: Event) => e.preventDefault();
		const wheel = (e: WheelEvent) => {
			if (e.ctrlKey) e.preventDefault();
		};
		document.addEventListener('gesturestart', stop);
		document.addEventListener('gesturechange', stop);
		window.addEventListener('wheel', wheel, { passive: false });
		return () => {
			document.removeEventListener('gesturestart', stop);
			document.removeEventListener('gesturechange', stop);
			window.removeEventListener('wheel', wheel);
		};
	});
</script>

<AppStatus />

{@render children()}
