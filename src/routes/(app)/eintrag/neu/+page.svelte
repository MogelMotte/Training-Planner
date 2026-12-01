<script lang="ts">
	import { Layers } from '@lucide/svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { CATEGORIES, ENTRY_TYPES, ENTRY_TYPE_KEYS } from '#lib/categories.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const isCoach = $derived(data.role === 'coach');
	const q = $derived(data.query);
	const types = $derived(ENTRY_TYPE_KEYS.filter((k) => k !== 'absence' || !isCoach));
	const TrainingIcon = CATEGORIES.wand.icon;
	// Ungerade Anzahl: letzte Kachel über die volle Breite, damit keine Lücke bleibt
	const regular = $derived(types.filter((k) => k !== 'absence'));
	const wide = (key: string, i: number) =>
		key === 'absence' || (regular.length % 2 === 1 && i === regular.length - 1);
</script>

<svelte:head><title>Neuer Eintrag · Speed Planner</title></svelte:head>

<PageHeader title="Neuer Eintrag" />

<div class="mx-auto grid max-w-2xl grid-cols-2 gap-3 px-4 py-4 md:px-8">
	<a
		href="/eintrag/neu/training{q}"
		class="col-span-2 flex items-center gap-4 card p-4 transition hover:border-accent"
	>
		<span class="grid size-12 place-items-center rounded-xl bg-accent/15 text-accent">
			<TrainingIcon class="size-6" />
		</span>
		<span>
			<span class="block font-bold">Training</span>
			<span class="text-sm text-muted">
				{isCoach ? 'Kraft, Ausdauer oder Wand' : 'Für dich selbst – Kraft, Ausdauer oder Wand'}
			</span>
		</span>
	</a>
	{#each types as key, i (key)}
		{@const t = ENTRY_TYPES[key]}
		{@const Icon = t.icon}
		<a
			href="/eintrag/neu/{t.slug}{q}"
			class="flex flex-col items-start gap-3 card p-4 transition hover:border-muted {wide(key, i)
				? 'col-span-2'
				: ''}"
		>
			<span
				class="grid size-11 place-items-center rounded-xl"
				style="color: {t.color}; background-color: color-mix(in srgb, {t.color} 15%, transparent)"
			>
				<Icon class="size-6" />
			</span>
			<span class="font-bold">{key === 'absence' ? 'Verletzt oder krank melden' : t.label}</span>
		</a>
	{/each}
	{#if isCoach}
		<a
			href="/phase/neu{q}"
			class="col-span-2 flex items-center gap-4 card p-4 transition hover:border-muted"
		>
			<span class="grid size-11 place-items-center rounded-xl bg-surface-2 text-text">
				<Layers class="size-6" />
			</span>
			<span>
				<span class="block font-bold">Trainingsphase</span>
				<span class="text-sm text-muted">Hypertrophie, Maximalkraft, … über einen Zeitraum</span>
			</span>
		</a>
	{/if}
</div>
