<script lang="ts">
	import EntryForm from '#lib/components/EntryForm.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { ENTRY_TYPES } from '#lib/categories.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const title = $derived(
		data.type === 'absence' ? 'Verletzt/Krank melden' : `${ENTRY_TYPES[data.type].label} eintragen`
	);
</script>

<svelte:head><title>{title} · Speed Planner</title></svelte:head>

<PageHeader {title} />

<div class="mx-auto max-w-2xl px-4 py-4 md:px-8">
	<EntryForm
		type={data.type}
		mode="create"
		role={data.role}
		values={data.values}
		groups={data.groups}
		connected={data.connected}
		error={form?.message}
		cancelHref="/kalender?datum={data.values.date}"
	/>
</div>
