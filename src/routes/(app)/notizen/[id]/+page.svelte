<script lang="ts">
	import { page } from '$app/state';
	import { ArrowLeft, Timer } from '@lucide/svelte';
	import NoteTopic from '#lib/components/NoteTopic.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import StrengthPanel from '#lib/components/StrengthPanel.svelte';
	import { CATEGORIES } from '#lib/categories.ts';
	import { isStrengthExercise, KRAFT_TOPICS, WALL_TOPICS } from '#lib/notes.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const tabs = [
		{ key: 'wand', label: 'Wand', color: CATEGORIES.wand.color },
		{ key: 'kraft', label: 'Kraft', color: CATEGORIES.kraft.color }
	] as const;
	const tab = $derived(page.url.searchParams.get('bereich') === 'kraft' ? 'kraft' : 'wand');

	const notesFor = (area: string, topic: string) =>
		data.notes.filter((n) => n.area === area && n.topic === topic);
	const valuesFor = (exercise: string) => data.values.filter((v) => v.exercise === exercise);
	const name = $derived(`${data.athlete.name}#${data.athlete.tag}`);
</script>

<svelte:head><title>Notizen · {name} · Speed Planner</title></svelte:head>

<PageHeader
	title={data.isSelf ? 'Meine Notizen' : data.athlete.name}
	subtitle={data.isSelf ? 'Feedback deiner Coaches' : `Notizen · ${name}`}
>
	{#snippet actions()}
		{#if !data.isSelf}
			<a href="/notizen" class="btn-ghost px-3" aria-label="Zurück zur Übersicht">
				<ArrowLeft class="size-5" />
			</a>
		{/if}
	{/snippet}
</PageHeader>

<div class="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4 md:px-8">
	<div class="flex flex-wrap items-center gap-2">
		<nav class="grid flex-1 grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" aria-label="Bereich">
			{#each tabs as t (t.key)}
				<a
					href="?bereich={t.key}"
					data-sveltekit-replacestate
					data-sveltekit-noscroll
					aria-current={tab === t.key ? 'page' : undefined}
					class="flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition {tab ===
					t.key
						? 'bg-surface text-text shadow'
						: 'text-muted'}"
				>
					<span class="size-2 rounded-full" style="background-color: {t.color}"></span>{t.label}
				</a>
			{/each}
		</nav>
		<a href="/runs?athlet={data.athlete.id}" class="btn-secondary min-h-11 text-sm">
			<Timer class="size-4" /> Run-Statistik
		</a>
	</div>

	{#if !data.notes.length && !data.values.length}
		<p class="rounded-xl bg-surface-2 p-3 text-sm text-muted">
			{data.canWrite
				? 'Noch keine Notizen. Tippe bei einem Wandpart oder einer Übung auf „+ Notiz“.'
				: 'Noch keine Notizen von deinen Coaches.'}
		</p>
	{/if}

	{#if tab === 'wand'}
		<h2 class="text-sm font-semibold text-muted">Speedroute – Notizen pro Wandpart</h2>
		{#each Object.entries(WALL_TOPICS) as [topic, label] (topic)}
			<NoteTopic
				area="wand"
				{topic}
				{label}
				notes={notesFor('wand', topic)}
				canWrite={data.canWrite}
				me={data.me}
				{form}
			/>
		{/each}
	{:else}
		<h2 class="text-sm font-semibold text-muted">Kraft – Notizen und Werte pro Übung</h2>
		{#each Object.entries(KRAFT_TOPICS) as [topic, label] (topic)}
			<div class="flex flex-col gap-0">
				<NoteTopic
					area="kraft"
					{topic}
					{label}
					notes={notesFor('kraft', topic)}
					canWrite={data.canWrite}
					me={data.me}
					{form}
				/>
				{#if isStrengthExercise(topic)}
					<div
						class="-mt-3 rounded-b-2xl border border-t-0 border-border bg-surface px-4 pt-1 pb-4"
					>
						<StrengthPanel
							exercise={topic}
							values={valuesFor(topic)}
							canWrite={data.canWrite}
							me={data.me}
							{form}
						/>
					</div>
				{/if}
			</div>
		{/each}
	{/if}
</div>
