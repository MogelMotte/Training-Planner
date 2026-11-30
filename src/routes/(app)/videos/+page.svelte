<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { Video } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import VideoCard from '#lib/components/VideoCard.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	function setFilter(key: string, value: string) {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nur lokal zum Bauen eines Links
		const params = new URLSearchParams(page.url.search);
		if (value) params.set(key, value);
		else params.delete(key);
		const qs = params.toString();
		void goto(`/videos${qs ? `?${qs}` : ''}`, { reset: false });
	}
	const active = $derived(!!(data.filters.athleteId || data.filters.from || data.filters.to));
</script>

<svelte:head><title>Videos · Speed Planner</title></svelte:head>

<PageHeader title="Videos" />

<div class="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4 md:px-8">
	<!-- Filter in einer Zeile oberhalb -->
	<div class="flex flex-wrap items-end gap-2">
		{#if data.athletes.length > 1}
			<label class="flex min-w-40 flex-1 flex-col gap-1 text-xs text-muted sm:flex-none">
				Athlet:in
				<select
					class="input"
					value={data.filters.athleteId ?? ''}
					onchange={(e) => setFilter('athlet', e.currentTarget.value)}
				>
					<option value="">Alle</option>
					{#each data.athletes as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
				</select>
			</label>
		{/if}
		<label class="flex flex-1 flex-col gap-1 text-xs text-muted sm:flex-none">
			Von
			<input
				class="input"
				type="date"
				value={data.filters.from ?? ''}
				onchange={(e) => setFilter('von', e.currentTarget.value)}
			/>
		</label>
		<label class="flex flex-1 flex-col gap-1 text-xs text-muted sm:flex-none">
			Bis
			<input
				class="input"
				type="date"
				value={data.filters.to ?? ''}
				onchange={(e) => setFilter('bis', e.currentTarget.value)}
			/>
		</label>
		{#if active}
			<a href="/videos" class="btn-ghost min-h-11 text-sm">Zurücksetzen</a>
		{/if}
	</div>

	{#if data.videos.length}
		<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
			{#each data.videos as v (v.id)}<VideoCard video={v} showDate />{/each}
		</div>
	{:else}
		<EmptyState
			icon={Video}
			title={active ? 'Keine Videos gefunden' : 'Noch keine Videos'}
			text={active
				? 'Für diese Filter gibt es keine Videos.'
				: 'Lade Videos in einer Trainingseinheit im Reiter „Videos“ hoch.'}
		/>
	{/if}
</div>
