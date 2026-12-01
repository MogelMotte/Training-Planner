<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import {
		ArrowLeft,
		Clock,
		Copy,
		Lock,
		MapPin,
		Pencil,
		Trash2,
		Users,
		Video
	} from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import RunsTab from '#lib/components/RunsTab.svelte';
	import VideoCard from '#lib/components/VideoCard.svelte';
	import VideoSortBar from '#lib/components/VideoSortBar.svelte';
	import {
		filterByKind,
		groupByAthlete,
		sortByTime,
		type VideoKind,
		type VideoSort
	} from '#lib/video/group.ts';
	import PartsTab from '#lib/components/PartsTab.svelte';
	import VideoKindFilter from '#lib/components/VideoKindFilter.svelte';
	import VideoUploader from '#lib/components/VideoUploader.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import { eventTime } from '#lib/calendar.ts';
	import { eventStyle } from '#lib/categories.ts';
	import { labelFullDate, labelShortDate } from '#lib/dates.ts';
	import { formatRest } from '#lib/training.ts';
	import { partInfo, runInfo } from '#lib/video/labels.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const ev = $derived(data.event);
	const style = $derived(eventStyle(ev));
	const color = $derived(style.color);
	const Icon = $derived(style.icon);
	const isTraining = $derived(ev.type === 'training');
	const heading = $derived(ev.title || style.label);

	const tabs = $derived([
		{ key: 'plan', label: 'Plan' },
		...(ev.category === 'wand'
			? [
					{ key: 'runs', label: 'Runs' },
					{ key: 'parts', label: 'Parts' }
				]
			: []),
		{ key: 'videos', label: 'Videos' }
	]);
	const tab = $derived(
		tabs.some((t) => t.key === page.url.searchParams.get('reiter'))
			? page.url.searchParams.get('reiter')!
			: 'plan'
	);

	let videoSort = $state<VideoSort>('gruppiert');
	let videoTarget = $state<number | null>(null);
	let videoKind = $state<VideoKind>('alle');
	let videoSection = $state<string | null>(null);
	const shownVideos = $derived(filterByKind(data.videos, videoKind, videoSection));
	const hasParts = $derived(data.videos.some((v) => v.part_id));

	const confirmDelete = (e: SubmitEvent) => {
		if (!confirm('Diesen Eintrag wirklich löschen?')) e.preventDefault();
	};
</script>

<svelte:head><title>{heading} · Speed Planner</title></svelte:head>

<header
	class="sticky top-0 z-20 border-b border-border bg-bg/95 pt-safe backdrop-blur md:static md:border-0 md:bg-transparent"
>
	<div class="mx-auto flex max-w-3xl items-center gap-2 px-2 py-2 md:px-8 md:py-4">
		<a
			href="/kalender?datum={ev.date}"
			class="btn-ghost min-h-10 px-2"
			aria-label="Zurück zum Kalender"
		>
			<ArrowLeft class="size-6" />
		</a>
		<div class="min-w-0 flex-1"></div>
		{#if data.canEdit}
			{#if isTraining}
				<a
					href="/eintrag/neu/training?von={ev.id}"
					class="btn-ghost min-h-10 px-3"
					title="Duplizieren"
				>
					<Copy class="size-5" /><span class="sr-only md:not-sr-only">Duplizieren</span>
				</a>
			{/if}
			<a href="/einheit/{ev.id}/bearbeiten" class="btn-ghost min-h-10 px-3" title="Bearbeiten">
				<Pencil class="size-5" /><span class="sr-only md:not-sr-only">Bearbeiten</span>
			</a>
			<form method="POST" action="?/delete" use:enhance onsubmit={confirmDelete}>
				<button class="btn-ghost min-h-10 px-3 text-danger hover:text-danger" title="Löschen">
					<Trash2 class="size-5" /><span class="sr-only md:not-sr-only">Löschen</span>
				</button>
			</form>
		{/if}
	</div>
</header>

<div class="mx-auto flex max-w-3xl flex-col gap-4 px-4 pb-8 md:px-8">
	{#if !form?.action}<FormError message={form?.message} />{/if}

	<!-- Kopf -->
	<section class="relative overflow-hidden rounded-2xl border border-border bg-surface p-4 pl-6">
		<span class="absolute inset-y-0 left-0 w-2" style="background-color: {color}"></span>
		<div class="mb-2 flex flex-wrap items-center gap-2">
			{#if Icon}
				<span
					class="flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold"
					style="color: {color}; background-color: color-mix(in srgb, {color} 15%, transparent)"
				>
					<Icon class="size-3.5" />
					{style.label}
				</span>
			{/if}
			{#if ev.visibility === 'private'}
				<span class="flex items-center gap-1 text-xs text-muted">
					<Lock class="size-3.5" /> Nur für die Person und ihre Coaches
				</span>
			{/if}
			{#if ev.group_name}<span class="text-xs text-muted">Gruppe „{ev.group_name}“</span>{/if}
		</div>
		<h1 class="text-2xl font-extrabold tracking-tight">{heading}</h1>
		<div class="mt-3 flex flex-col gap-1.5 text-sm">
			<p class="flex flex-wrap items-center gap-x-2">
				<Clock class="size-4 shrink-0 text-muted" />
				{#if ev.end_date !== ev.date}
					<span>{labelShortDate(ev.date)} – {labelShortDate(ev.end_date)}</span>
				{:else}
					<span>{labelFullDate(ev.date)}</span>
					<span class="time text-muted">{eventTime(ev)}</span>
				{/if}
			</p>
			{#if ev.location}<p class="flex items-center gap-2">
					<MapPin class="size-4 text-muted" />{ev.location}
				</p>{/if}
			<p class="flex items-start gap-2">
				<Users class="mt-0.5 size-4 shrink-0 text-muted" />
				<span>
					{#if ev.all}
						<strong>Alle</strong>
						{#if data.athletes.length}
							<span class="text-muted">· {data.athletes.map((a) => a.name).join(', ')}</span>
						{/if}
					{:else if data.athletes.length}
						{data.athletes.map((a) => a.name).join(', ')}
					{:else}
						<span class="text-muted">Nur für dich</span>
					{/if}
				</span>
			</p>
		</div>
	</section>

	{#if !isTraining}
		<section class="card p-4">
			<h2 class="mb-2 font-bold">Notiz</h2>
			{#if ev.plan}
				<p class="leading-relaxed whitespace-pre-wrap">{ev.plan}</p>
			{:else}
				<p class="text-sm text-muted">Keine Notiz.</p>
			{/if}
		</section>
		{#if data.creator}
			<p class="text-center text-xs text-muted">Eingetragen von {data.creator}</p>
		{/if}
	{:else}
		<!-- Reiter -->
		<nav
			class="grid gap-1 rounded-xl bg-surface-2 p-1"
			style="grid-template-columns: repeat({tabs.length}, 1fr)"
			aria-label="Reiter"
		>
			{#each tabs as t (t.key)}
				<a
					href="?reiter={t.key}"
					data-sveltekit-replacestate
					data-sveltekit-noscroll
					aria-current={tab === t.key ? 'page' : undefined}
					class="rounded-lg py-2 text-center text-sm font-semibold transition {tab === t.key
						? 'bg-surface text-text shadow'
						: 'text-muted'}"
				>
					{t.label}
				</a>
			{/each}
		</nav>

		{#if tab === 'plan'}
			{#if data.exercises.length}
				<section class="overflow-hidden card">
					<h2 class="px-4 pt-4 font-bold">Übungen</h2>
					<table class="mt-2 w-full text-sm">
						<thead class="text-left text-xs text-muted">
							<tr>
								<th class="px-4 py-2 font-medium">Übung</th>
								<th class="px-2 py-2 text-right font-medium">Sätze × Wdh.</th>
								<th class="px-2 py-2 text-right font-medium">Pause</th>
								<th class="px-4 py-2 text-right font-medium">kg</th>
							</tr>
						</thead>
						<tbody>
							{#each data.exercises as ex (ex.id)}
								<tr class="border-t border-border">
									<td class="px-4 py-3 font-semibold">{ex.name}</td>
									<td class="time px-2 py-3 text-right">{ex.sets ?? '–'} × {ex.reps ?? '–'}</td>
									<td class="time px-2 py-3 text-right text-muted">
										{formatRest(ex.rest_seconds)}
									</td>
									<td class="time px-4 py-3 text-right">
										{ex.weight_kg === null ? '–' : String(ex.weight_kg).replace('.', ',')}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</section>
			{/if}
			<section class="card p-4">
				<h2 class="mb-2 font-bold">Trainingsplan</h2>
				{#if ev.plan}
					<p class="leading-relaxed whitespace-pre-wrap">{ev.plan}</p>
				{:else}
					<p class="text-sm text-muted">Kein Plan eingetragen.</p>
				{/if}
			</section>
			{#if data.creator}<p class="text-center text-xs text-muted">
					Angelegt von {data.creator}
				</p>{/if}
		{:else if tab === 'runs'}
			<RunsTab
				runs={data.runs}
				writable={data.writable}
				{form}
				videoByRun={Object.fromEntries(
					data.videos.filter((v) => v.run_id).map((v) => [v.run_id, v.id])
				)}
			/>
		{:else if tab === 'parts'}
			<PartsTab
				parts={data.parts}
				writable={data.writable}
				{form}
				videoByPart={Object.fromEntries(
					data.videos.filter((v) => v.part_id).map((v) => [v.part_id, v.id])
				)}
			/>
		{:else}
			{#if data.videoUploaders.length}
				<VideoUploader
					eventId={ev.id}
					athletes={data.videoUploaders}
					runs={data.runs}
					parts={data.parts}
					isWall={ev.category === 'wand'}
				/>
			{/if}
			{#if data.videos.length}
				{#if hasParts || ev.category === 'wand'}
					<VideoKindFilter bind:kind={videoKind} bind:section={videoSection} />
				{/if}
				<VideoSortBar
					bind:sort={videoSort}
					bind:targetMs={videoTarget}
					groupedLabel="Nach Athlet:in"
				/>
				{#if !shownVideos.length}
					<p class="card p-6 text-center text-sm text-muted">Keine Videos für diesen Filter.</p>
				{:else if videoSort === 'gruppiert'}
					{#each groupByAthlete(shownVideos) as g (g.key)}
						<section class="flex flex-col gap-2">
							<h2 class="flex items-baseline justify-between font-bold">
								{g.label}<span class="text-xs font-normal text-muted">{g.videos.length}</span>
							</h2>
							<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
								{#each g.videos as v (v.id)}
									<VideoCard
										id={v.id}
										hasThumb={v.has_thumb}
										durationMs={v.duration_ms}
										title={v.athlete_name}
										run={runInfo(v)}
										part={partInfo(v)}
									/>
								{/each}
							</div>
						</section>
					{/each}
				{:else}
					<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
						{#each sortByTime(shownVideos, videoSort, videoTarget) as v (v.id)}
							<VideoCard
								id={v.id}
								hasThumb={v.has_thumb}
								durationMs={v.duration_ms}
								title={v.athlete_name}
								run={runInfo(v)}
								part={partInfo(v)}
							/>
						{/each}
					</div>
				{/if}
			{:else}
				<EmptyState
					icon={Video}
					title="Noch keine Videos"
					text="Videos zu dieser Einheit erscheinen hier."
				/>
			{/if}
		{/if}
	{/if}
</div>
