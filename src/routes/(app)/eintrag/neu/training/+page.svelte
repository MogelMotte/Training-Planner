<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import TrainingForm from '#lib/components/TrainingForm.svelte';
	import { Users } from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Neues Training · Speed Planner</title></svelte:head>

<PageHeader title={data.isCopy ? 'Training duplizieren' : 'Neues Training'} />

<div class="mx-auto max-w-2xl px-4 py-4 md:px-8">
	{#if !data.selfOnly && !data.groups.length && !data.connected.length}
		<EmptyState
			icon={Users}
			title="Noch keine Athlet:innen"
			text="Lade zuerst Athlet:innen ein oder erstell eine Gruppe – dann kannst du Trainings planen."
		>
			<a href="/team" class="btn-primary">Zum Team</a>
		</EmptyState>
	{:else}
		<TrainingForm
			mode="create"
			values={data.values}
			groups={data.groups}
			connected={data.connected}
			exercises={data.exercises}
			defaults={data.defaults}
			presets={data.presets}
			wallPresets={data.wallPresets}
			error={form?.message}
			cancelHref="/kalender?datum={data.values.date}"
			selfOnly={data.selfOnly}
		/>
	{/if}
</div>
