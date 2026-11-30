<script lang="ts">
	import { CircleCheck, CircleX } from '@lucide/svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Systemstatus · Speed Planner</title></svelte:head>

<div class="mx-auto flex max-w-md flex-col gap-4 px-4 py-10">
	<h1 class="text-2xl font-extrabold">Systemstatus</h1>
	{#each [{ label: 'Datenbank (D1)', ok: data.db }, { label: 'Video-Speicher (R2)', ok: data.r2 }] as item (item.label)}
		<div class="flex items-center justify-between card p-4">
			<span class="font-medium">{item.label}</span>
			{#if item.ok}
				<span class="flex items-center gap-1 text-success"><CircleCheck class="size-5" /> OK</span>
			{:else}
				<span class="flex items-center gap-1 text-danger"><CircleX class="size-5" /> Fehler</span>
			{/if}
		</div>
	{/each}
	{#if data.migrations.length}
		<p class="text-sm text-muted">Migrationen: {data.migrations.join(', ')}</p>
	{/if}
	{#if data.error}<p class="text-sm text-danger">{data.error}</p>{/if}
	<a href="/kalender" class="btn-secondary">Zur App</a>
</div>
