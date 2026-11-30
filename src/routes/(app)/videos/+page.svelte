<script lang="ts">
	import { Video } from '@lucide/svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<svelte:head><title>Videos · Speed Planner</title></svelte:head>

<PageHeader title="Videos" />

<div class="mx-auto max-w-5xl px-4 py-4 md:px-8">
	<EmptyState
		icon={Video}
		title="Noch keine Videos"
		text="Lade Videos zu deinen Trainings hoch, z. B. Läufe an der Wand."
	/>
</div>
