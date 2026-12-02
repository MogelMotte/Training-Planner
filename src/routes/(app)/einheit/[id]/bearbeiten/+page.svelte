<script lang="ts">
	import EntryForm from '#lib/components/EntryForm.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import TrainingForm from '#lib/components/TrainingForm.svelte';
	import { ENTRY_TYPES } from '#lib/categories.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const title = $derived(
		data.kind === 'training' ? 'Training bearbeiten' : `${ENTRY_TYPES[data.type].label} bearbeiten`
	);
</script>

<svelte:head><title>{title} · Speed Planner</title></svelte:head>

<PageHeader {title} />

<div class="mx-auto max-w-2xl px-4 py-4 md:px-8">
	{#if data.kind === 'training'}
		<TrainingForm
			mode="edit"
			values={data.values}
			groups={data.groups}
			connected={data.connected}
			exercises={data.exercises}
			defaults={data.defaults}
			presets={data.presets}
			wallPresets={data.wallPresets}
			error={form?.message}
			cancelHref="/einheit/{data.id}"
			selfOnly={data.selfOnly}
		/>
	{:else}
		<EntryForm
			type={data.type}
			mode="edit"
			role={data.role}
			values={data.values}
			groups={data.groups}
			connected={data.connected}
			error={form?.message}
			cancelHref="/einheit/{data.id}"
		/>
	{/if}
</div>
