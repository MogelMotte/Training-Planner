<script lang="ts">
	import { enhance } from '$app/forms';
	import { Trash2 } from '@lucide/svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import PhaseForm from '#lib/components/PhaseForm.svelte';
	import { PHASES } from '#lib/categories.ts';
	import { labelShortDate } from '#lib/dates.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const p = $derived(PHASES[data.phase.type]);
</script>

<svelte:head><title>{p.label} · Speed Planner</title></svelte:head>

<PageHeader title={p.label} subtitle="Trainingsphase" />

<div class="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-4 md:px-8">
	<section class="relative overflow-hidden rounded-2xl border border-border bg-surface p-4 pl-6">
		<span class="absolute inset-y-0 left-0 w-2" style="background-color: {p.color}"></span>
		<p class="font-semibold">
			{labelShortDate(data.phase.start_date)} – {labelShortDate(data.phase.end_date)}
		</p>
		<p class="text-sm text-muted">
			{data.phase.group_name ? `Gruppe „${data.phase.group_name}“ · ` : ''}{data.phase.all_athletes
				? 'Alle'
				: data.athletes.join(', ')}
		</p>
		{#if data.phase.note}<p class="mt-2 whitespace-pre-wrap">{data.phase.note}</p>{/if}
	</section>

	{#if data.canEdit}
		<h2 class="mt-2 font-bold">Bearbeiten</h2>
		<PhaseForm
			mode="edit"
			values={data.values}
			groups={data.groups}
			connected={data.connected}
			error={form?.message}
			cancelHref="/kalender?ansicht=monat&datum={data.phase.start_date}"
		/>
		<form
			method="POST"
			action="?/delete"
			use:enhance
			onsubmit={(e) => {
				if (!confirm('Diese Phase wirklich löschen?')) e.preventDefault();
			}}
		>
			<button class="btn-ghost w-full text-danger hover:text-danger">
				<Trash2 class="size-4" /> Phase löschen
			</button>
		</form>
	{/if}
</div>
