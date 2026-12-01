<script lang="ts">
	import { page } from '$app/state';
	import { ArrowLeft, Plus, Timer } from '@lucide/svelte';
	import NoteTopic from '#lib/components/NoteTopic.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import StrengthPanel from '#lib/components/StrengthPanel.svelte';
	import { CATEGORIES } from '#lib/categories.ts';
	import {
		customExerciseKey,
		CUSTOM_PREFIX,
		hasStrengthValues,
		KRAFT_TOPICS,
		WALL_TOPICS
	} from '#lib/notes.ts';
	import WallMap from '#lib/components/WallMap.svelte';
	import type { WallPart } from '#lib/runs.ts';
	import { findSpot, VIEW_LABELS, viewForPart } from '#lib/wall.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const tabs = [
		{ key: 'wand', label: 'Wand', color: CATEGORIES.wand.color },
		{ key: 'kraft', label: 'Kraft', color: CATEGORIES.kraft.color }
	] as const;
	const tab = $derived(page.url.searchParams.get('bereich') === 'kraft' ? 'kraft' : 'wand');

	// Allgemeine Notizen (ohne Stelle) pro Thema
	const notesFor = (area: string, topic: string) =>
		data.notes.filter((n) => n.area === area && n.topic === topic && !n.spot);

	// Wand: Part auswählen, Wandkarte, Notizen an einzelnen Stellen
	let part = $state<WallPart>('tomoa');
	let spotId = $state<string | null>(null);
	const view = $derived(viewForPart(part));
	const spot = $derived(spotId ? findSpot(spotId) : null);
	const spotNotes = $derived(spotId ? data.notes.filter((n) => n.spot === spotId) : []);
	const spotCounts = $derived.by(() => {
		const counts: Record<string, number> = {};
		for (const n of data.notes) if (n.spot) counts[n.spot] = (counts[n.spot] ?? 0) + 1;
		return counts;
	});
	const partCount = (p: string) =>
		data.notes.filter((n) => n.area === 'wand' && n.topic === p).length;
	function pickPart(p: WallPart) {
		if (viewForPart(p) !== view) spotId = null;
		part = p;
	}
	const valuesFor = (exercise: string) => data.values.filter((v) => v.exercise === exercise);
	const name = $derived(`${data.athlete.name}#${data.athlete.tag}`);

	// Eigene Übungen: alle, zu denen es schon Einträge gibt, plus neu hinzugefügte (noch leere)
	let added = $state<string[]>([]);
	let newExercise = $state('');
	let customError = $state('');
	const kraftTopics = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- wird in $derived neu erzeugt
		const custom = new Set<string>(added);
		for (const n of data.notes)
			if (n.area === 'kraft' && n.topic.startsWith(CUSTOM_PREFIX)) custom.add(n.topic);
		for (const v of data.values) if (v.exercise.startsWith(CUSTOM_PREFIX)) custom.add(v.exercise);
		const fixed = Object.entries(KRAFT_TOPICS).filter(([k]) => k !== 'sonstiges');
		const customList = [...custom]
			.sort((a, b) => a.localeCompare(b, 'de'))
			.map((k) => [k, k.slice(CUSTOM_PREFIX.length)] as [string, string]);
		return [...fixed, ...customList, ['sonstiges', KRAFT_TOPICS.sonstiges] as [string, string]];
	});

	function addCustom() {
		customError = '';
		const key = customExerciseKey(newExercise);
		if (!key) {
			customError = 'Der Name muss 2–40 Zeichen lang sein.';
			return;
		}
		const exists = kraftTopics.some(
			([, label]) =>
				label.toLocaleLowerCase('de') === key.slice(CUSTOM_PREFIX.length).toLocaleLowerCase('de')
		);
		if (exists) {
			customError = 'Diese Übung gibt es schon.';
			return;
		}
		added.push(key);
		newExercise = '';
	}
</script>

<svelte:head><title>Notizen · {name} · Speed Planner</title></svelte:head>

<PageHeader
	title={data.isSelf ? 'Meine Notizen' : data.athlete.name}
	subtitle={data.isSelf ? 'Von dir und deinen Coaches' : `Notizen · ${name}`}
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
			{data.isSelf
				? 'Hier sammeln du und deine Coaches Notizen und Kraftwerte. Tippe auf „+ Notiz“, um z. B. festzuhalten, wie es sich angefühlt hat.'
				: 'Noch keine Notizen. Tippe bei einem Wandpart oder einer Übung auf „+ Notiz“.'}
		</p>
	{/if}

	{#if tab === 'wand'}
		<!-- Wandpart wählen -->
		<div class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Wandpart">
			{#each Object.entries(WALL_TOPICS) as [topic, label] (topic)}
				{@const n = partCount(topic)}
				<button
					type="button"
					role="tab"
					aria-selected={part === topic}
					class="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition {part ===
					topic
						? 'border-accent bg-accent/15 text-accent'
						: 'border-border text-muted'}"
					onclick={() => pickPart(topic as WallPart)}
				>
					{label}
					{#if n}<span class="time rounded-full bg-surface-2 px-1.5 text-[11px] text-text">
							{n}
						</span>{/if}
				</button>
			{/each}
		</div>

		<!-- Wandkarte -->
		<section class="flex flex-col gap-2 card p-3">
			<div class="flex items-baseline justify-between gap-2 px-1">
				<h2 class="font-bold">{VIEW_LABELS[view]}</h2>
				<span class="text-xs text-muted">Griff, Tritt oder Standfläche antippen</span>
			</div>
			<WallMap {view} counts={spotCounts} bind:selected={spotId} />
		</section>

		{#if spot}
			<NoteTopic
				area="wand"
				topic={spot.part}
				spot={spot.id}
				label="{spot.label} · {WALL_TOPICS[spot.part]}"
				notes={spotNotes}
				canWrite={data.canWrite}
				me={data.me}
				isAthlete={data.isSelf}
				{form}
			/>
		{/if}

		<!-- Allgemeine Notizen zum Part -->
		<NoteTopic
			area="wand"
			topic={part}
			label="{WALL_TOPICS[part]} allgemein"
			notes={notesFor('wand', part)}
			canWrite={data.canWrite}
			me={data.me}
			isAthlete={data.isSelf}
			{form}
		/>
	{:else}
		<h2 class="text-sm font-semibold text-muted">Kraft – Notizen und Werte pro Übung</h2>
		{#each kraftTopics as [topic, label] (topic)}
			<div class="flex flex-col">
				<NoteTopic
					area="kraft"
					{topic}
					{label}
					notes={notesFor('kraft', topic)}
					canWrite={data.canWrite}
					me={data.me}
					isAthlete={data.isSelf}
					{form}
				/>
				{#if hasStrengthValues(topic)}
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

		{#if data.canWrite}
			<form
				class="flex flex-col gap-2 card p-4"
				onsubmit={(e) => {
					e.preventDefault();
					addCustom();
				}}
			>
				<label class="label mb-0" for="newExercise">Weitere Übung</label>
				<div class="flex gap-2">
					<input
						class="input flex-1"
						id="newExercise"
						maxlength="40"
						placeholder="z. B. Bulgarian Split Squats, Dips …"
						bind:value={newExercise}
					/>
					<button class="btn-secondary"><Plus class="size-4" /> Hinzufügen</button>
				</div>
				{#if customError}<p class="text-sm text-danger">{customError}</p>{/if}
				<p class="text-xs text-muted">
					Danach kannst du für die Übung Notizen, 1RM und Arbeitssätze eintragen.
				</p>
			</form>
		{/if}
	{/if}
</div>
