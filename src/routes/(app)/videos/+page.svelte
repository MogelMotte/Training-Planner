<script lang="ts">
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { ChevronRight, Clapperboard, Video } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import VideoCard from '#lib/components/VideoCard.svelte';
	import { labelFullDate, labelShortDate } from '#lib/dates.ts';
	import VideoSortBar from '#lib/components/VideoSortBar.svelte';
	import {
		filterByKind,
		groupByAthlete,
		groupByTraining,
		sortByTime,
		type VideoKind,
		type VideoSort
	} from '#lib/video/group.ts';
	import { partInfo, runInfo } from '#lib/video/labels.ts';
	import VideoKindFilter from '#lib/components/VideoKindFilter.svelte';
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
	let kind = $state<VideoKind>('alle');
	let section = $state<string | null>(null);
	// Löschen-Modus: lange auf ein Video drücken → Kacheln wackeln, × löscht
	let editing = $state(false);
	let removed = $state<string[]>([]);
	let deleteError = $state<string | null>(null);
	const visible = $derived(data.videos.filter((v) => !removed.includes(v.id)));

	let hint = $state<string | null>(null);
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	/** Lange gedrückt: Löschen-Modus – nur wenn es überhaupt etwas zu löschen gibt */
	function startEditing() {
		if (visible.some((v) => v.can_delete)) {
			editing = true;
			return;
		}
		hint =
			'Diese Videos kannst du nicht löschen – nur eigene, selbst hochgeladene bzw. als Coach die deiner Athlet:innen und Gruppen.';
		clearTimeout(hintTimer);
		hintTimer = setTimeout(() => (hint = null), 5000);
	}

	async function removeVideo(id: string) {
		if (!confirm('Video wirklich löschen? Das lässt sich nicht rückgängig machen.')) return;
		deleteError = null;
		removed = [...removed, id];
		const res = await fetch(`/api/videos/${id}`, { method: 'DELETE' }).catch(() => null);
		if (!res?.ok) {
			removed = removed.filter((x) => x !== id);
			const body = (await res?.json().catch(() => null)) as { message?: string } | null;
			deleteError = body?.message ?? 'Video konnte nicht gelöscht werden.';
			return;
		}
		await invalidateAll();
		if (!visible.some((v) => v.can_delete)) editing = false;
	}

	const shown = $derived(filterByKind(visible, kind, section));
	const byTraining = $derived(groupByTraining(shown));
	const byAthlete = $derived(groupByAthlete(shown));
	let sort = $state<VideoSort>('gruppiert');
	let targetMs = $state<number | null>(null);
	const sorted = $derived(sort === 'gruppiert' ? [] : sortByTime(shown, sort, targetMs));
</script>

<svelte:head><title>Videos · Speed Planner</title></svelte:head>

<svelte:window onkeydown={(e: KeyboardEvent) => e.key === 'Escape' && (editing = false)} />

{#if hint && !editing}
	<div
		class="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6"
	>
		<p
			class="w-full max-w-md rounded-2xl bg-text px-4 py-3 text-sm font-semibold text-bg shadow-xl"
		>
			{hint}
		</p>
	</div>
{/if}

{#if editing}
	<!-- Löschen-Modus: oben fest, solange die Kacheln wackeln -->
	<div
		class="fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 md:bottom-6"
		data-pause-refresh
	>
		<div
			class="flex w-full max-w-md items-center justify-between gap-3 rounded-2xl bg-text px-4 py-3 text-bg shadow-xl"
		>
			<span class="text-sm font-semibold">
				{deleteError ?? 'Tipp auf × zum Löschen'}
			</span>
			<button
				class="rounded-full bg-accent px-4 py-1.5 text-sm font-bold text-accent-contrast"
				onclick={() => (editing = false)}
			>
				Fertig
			</button>
		</div>
	</div>
{/if}

<PageHeader
	title="Videos"
	subtitle="{data.videos.length} Video{data.videos.length === 1 ? '' : 's'}"
/>

<PullToRefresh onRefresh={() => invalidateAll()}>
	<!-- Tipp neben die Kacheln beendet den Löschen-Modus -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div
		class="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4 md:px-8"
		onclick={(e) => {
			if (editing && !(e.target as HTMLElement).closest('a, button')) editing = false;
		}}
	>
		<!-- Kamera-Station: offene Aufnahmen bzw. aktive Verbindung -->
		{#if data.openRecordings || data.stationConnected}
			<a
				href="/videos/aufnahmen"
				class="flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/10 p-3"
			>
				<span
					class="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-contrast"
				>
					<Clapperboard class="size-5" />
				</span>
				<span class="min-w-0 flex-1">
					<span class="block font-semibold">
						{data.openRecordings
							? `${data.openRecordings} Aufnahme${data.openRecordings === 1 ? '' : 'n'} zum Zuordnen`
							: 'Mit Kamera-Station verbunden'}
					</span>
					<span class="block truncate text-xs text-muted">Von der Kamera-Station</span>
				</span>
				<ChevronRight class="size-5 text-muted" />
			</a>
		{/if}

		<!-- Gruppierung -->
		<div class="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1 sm:w-80" role="tablist">
			{#each [{ key: 'training', label: 'Nach Training' }, { key: 'athlet', label: 'Nach Athlet:in' }] as g (g.key)}
				<button
					type="button"
					role="tab"
					aria-selected={data.filters.groupBy === g.key}
					class="rounded-lg py-2 text-sm font-semibold transition {data.filters.groupBy === g.key
						? 'bg-surface text-text shadow'
						: 'text-muted'}"
					onclick={() => setFilter('gruppe', g.key === 'training' ? '' : g.key)}
				>
					{g.label}
				</button>
			{/each}
		</div>

		<!-- Filter kompakt -->
		<div class="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
			{#if data.athletes.length > 1}
				<select
					class="col-span-2 input min-h-10 py-1 text-sm sm:w-56 {data.filters.athleteId
						? 'border-accent text-accent'
						: ''}"
					aria-label="Athlet:in"
					value={data.filters.athleteId ?? ''}
					onchange={(e) => setFilter('athlet', e.currentTarget.value)}
				>
					<option value="">Alle Athlet:innen</option>
					{#each data.athletes as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
				</select>
			{/if}
			<label
				class="flex items-center gap-2 rounded-xl border border-border bg-surface-2 pl-3 text-xs text-muted"
			>
				Von
				<input
					class="min-h-10 w-full min-w-0 border-0 bg-transparent py-1 pr-2 pl-0 text-sm text-text focus:ring-0"
					type="date"
					value={data.filters.from ?? ''}
					onchange={(e) => setFilter('von', e.currentTarget.value)}
				/>
			</label>
			<label
				class="flex items-center gap-2 rounded-xl border border-border bg-surface-2 pl-3 text-xs text-muted"
			>
				Bis
				<input
					class="min-h-10 w-full min-w-0 border-0 bg-transparent py-1 pr-2 pl-0 text-sm text-text focus:ring-0"
					type="date"
					value={data.filters.to ?? ''}
					onchange={(e) => setFilter('bis', e.currentTarget.value)}
				/>
			</label>
			{#if active}
				<a
					href="/videos{data.filters.groupBy === 'athlet' ? '?gruppe=athlet' : ''}"
					class="col-span-2 text-center text-sm font-medium text-accent sm:text-left"
				>
					Filter zurücksetzen
				</a>
			{/if}
		</div>

		{#if data.videos.length}
			<VideoKindFilter bind:kind bind:section />
			<VideoSortBar bind:sort bind:targetMs groupedLabel="Nach Gruppierung" />
		{/if}

		{#if !data.videos.length}
			<EmptyState
				icon={Video}
				title={active ? 'Keine Videos gefunden' : 'Noch keine Videos'}
				text={active
					? 'Für diese Filter gibt es keine Videos.'
					: 'Lade Videos in einer Trainingseinheit im Reiter „Videos“ hoch.'}
			/>
		{:else if !shown.length}
			<p class="card p-6 text-center text-sm text-muted">Keine Videos für diesen Filter.</p>
		{:else if sort !== 'gruppiert'}
			<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
				{#each sorted as v (v.id)}
					<VideoCard
						id={v.id}
						hasThumb={v.has_thumb}
						durationMs={v.duration_ms}
						title={v.athlete_name}
						meta="{labelShortDate(v.event_date)} · {v.event_label}"
						run={runInfo(v)}
						part={partInfo(v)}
						highlight={v.is_mine}
						{editing}
						canDelete={v.can_delete}
						onLongPress={startEditing}
						onDelete={() => removeVideo(v.id)}
					/>
				{/each}
			</div>
		{:else if data.filters.groupBy === 'training'}
			{#each byTraining as g (g.key)}
				<section class="flex flex-col gap-2">
					<a
						href="/einheit/{g.key}?reiter=videos"
						class="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-10 -mx-4 flex items-baseline justify-between gap-2 bg-bg/95 px-4 py-2 backdrop-blur md:static md:mx-0 md:bg-transparent md:px-0"
					>
						<span class="min-w-0 truncate font-bold">
							{labelFullDate(g.date)}
							<span class="font-normal text-muted">· {g.label}{g.time ? ` · ${g.time}` : ''}</span>
						</span>
						<span class="shrink-0 text-xs text-muted">{g.videos.length}</span>
					</a>
					<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
						{#each g.videos as v (v.id)}
							<VideoCard
								id={v.id}
								hasThumb={v.has_thumb}
								durationMs={v.duration_ms}
								title={v.athlete_name}
								run={runInfo(v)}
								part={partInfo(v)}
								highlight={v.is_mine}
								{editing}
								canDelete={v.can_delete}
								onLongPress={startEditing}
								onDelete={() => removeVideo(v.id)}
							/>
						{/each}
					</div>
				</section>
			{/each}
		{:else}
			{#each byAthlete as g (g.key)}
				<section class="flex flex-col gap-2">
					<h2
						class="sticky top-[calc(env(safe-area-inset-top)+3.5rem)] z-10 -mx-4 flex items-baseline justify-between bg-bg/95 px-4 py-2 font-bold backdrop-blur md:static md:mx-0 md:bg-transparent md:px-0"
					>
						{g.label}
						<span class="text-xs font-normal text-muted">{g.videos.length}</span>
					</h2>
					<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
						{#each g.videos as v (v.id)}
							<VideoCard
								id={v.id}
								hasThumb={v.has_thumb}
								durationMs={v.duration_ms}
								title={labelShortDate(v.event_date)}
								meta={v.event_label}
								run={runInfo(v)}
								part={partInfo(v)}
								{editing}
								canDelete={v.can_delete}
								onLongPress={startEditing}
								onDelete={() => removeVideo(v.id)}
							/>
						{/each}
					</div>
				</section>
			{/each}
		{/if}
	</div>
</PullToRefresh>
