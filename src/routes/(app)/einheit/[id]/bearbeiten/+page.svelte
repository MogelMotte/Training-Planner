<script lang="ts">
	import PageHeader from '#lib/components/PageHeader.svelte';
	import TrainingForm from '#lib/components/TrainingForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Training bearbeiten · Speed Planner</title></svelte:head>

<PageHeader title="Training bearbeiten" />

<div class="mx-auto max-w-2xl px-4 py-4 md:px-8">
	<TrainingForm
		mode="edit"
		values={data.values}
		groups={data.groups}
		connected={data.connected}
		exercises={data.exercises}
		error={form?.message}
		cancelHref="/einheit/{data.id}"
	/>
</div>
