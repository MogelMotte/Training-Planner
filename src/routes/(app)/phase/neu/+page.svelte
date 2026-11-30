<script lang="ts">
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import PhaseForm from '#lib/components/PhaseForm.svelte';
	import { Users } from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Trainingsphase · Speed Planner</title></svelte:head>

<PageHeader title="Trainingsphase festlegen" />

<div class="mx-auto max-w-2xl px-4 py-4 md:px-8">
	{#if !data.groups.length && !data.connected.length}
		<EmptyState icon={Users} title="Noch keine Athlet:innen" text="Lade zuerst Athlet:innen ein.">
			<a href="/team" class="btn-primary">Zum Team</a>
		</EmptyState>
	{:else}
		<PhaseForm
			mode="create"
			values={data.values}
			groups={data.groups}
			connected={data.connected}
			error={form?.message}
			cancelHref="/kalender?datum={data.values.startDate}"
		/>
	{/if}
</div>
