<script lang="ts">
	import { NotebookPen } from '@lucide/svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
</script>

<svelte:head><title>Notizen · Speed Planner</title></svelte:head>

<PageHeader title="Notizen" />

<div class="mx-auto max-w-5xl px-4 py-4 md:px-8">
	<EmptyState
		icon={NotebookPen}
		title="Noch keine Notizen"
		text="Hier findest du das Feedback deiner Coaches zu Wandparts und Kraftwerten."
	/>
</div>
