<script lang="ts">
	/**
	 * Globale Statusanzeigen: dünner Ladebalken beim Seitenwechsel und Hinweis bei fehlendem Internet.
	 */
	import { navigating } from '$app/state';
	import { WifiOff } from '@lucide/svelte';
	import { onMount } from 'svelte';

	let online = $state(true);
	onMount(() => {
		online = navigator.onLine;
		const on = () => (online = true);
		const off = () => (online = false);
		window.addEventListener('online', on);
		window.addEventListener('offline', off);
		return () => {
			window.removeEventListener('online', on);
			window.removeEventListener('offline', off);
		};
	});
</script>

{#if navigating.to}
	<div
		class="fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden"
		role="progressbar"
		aria-label="Lädt"
	>
		<div class="loading-bar h-full w-1/3 bg-accent"></div>
	</div>
{/if}

{#if !online}
	<div
		class="fixed inset-x-0 top-0 z-40 flex items-center justify-center gap-2 bg-danger px-4 py-1.5 pt-safe text-sm font-semibold text-white"
		role="status"
	>
		<WifiOff class="size-4" /> Offline – Änderungen werden erst gespeichert, wenn du wieder online bist.
	</div>
{/if}

<style>
	.loading-bar {
		animation: loading 1s ease-in-out infinite;
	}
	@keyframes loading {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(300%);
		}
	}
</style>
