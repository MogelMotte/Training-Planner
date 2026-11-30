<script lang="ts">
	import { Timer } from '@lucide/svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<svelte:head><title>Runs · Speed Planner</title></svelte:head>

<PageHeader title="Runs" />

<div class="mx-auto max-w-5xl px-4 py-4 md:px-8">
	<EmptyState
		icon={Timer}
		title="Noch keine Runs"
		text="Trage deine Läufe in einer Wand-Einheit ein – hier siehst du dann Bestzeiten und Statistik."
	/>
</div>
