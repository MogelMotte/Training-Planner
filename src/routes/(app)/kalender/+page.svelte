<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { CalendarDays, ChevronLeft, ChevronRight, SlidersHorizontal } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import EventCard from '#lib/components/EventCard.svelte';
	import Fab from '#lib/components/Fab.svelte';
	import type { CalendarEvent, CalendarPhase } from '#lib/calendar.ts';
	import { CATEGORIES, ENTRY_TYPES, eventStyle, isPhaseType, PHASES } from '#lib/categories.ts';
	import {
		addDays,
		addMonths,
		dayOfMonth,
		isoWeek,
		labelDayMonth,
		labelFullDate,
		labelMonthYear,
		labelWeekdayShort,
		weekdayIndex,
		rangeDays,
		type ISODate
	} from '#lib/dates.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const views = [
		{ key: 'tag', label: 'Tag' },
		{ key: 'woche', label: 'Woche' },
		{ key: 'monat', label: 'Monat' }
	] as const;

	let showFilters = $state(false);
	const activeFilters = $derived(
		(data.filters.groupId ? 1 : 0) +
			(data.filters.athleteId ? 1 : 0) +
			(data.filters.onlyMine ? 1 : 0)
	);

	/** Link mit geänderten Parametern (alle anderen bleiben erhalten). */
	function href(changes: Record<string, string | null>) {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nur lokal zum Bauen eines Links
		const params = new URLSearchParams(page.url.search);
		for (const [k, v] of Object.entries(changes)) {
			if (v === null || v === '') params.delete(k);
			else params.set(k, v);
		}
		const qs = params.toString();
		return `/kalender${qs ? `?${qs}` : ''}`;
	}

	const step = (dir: 1 | -1) =>
		data.view === 'tag'
			? addDays(data.date, dir)
			: data.view === 'woche'
				? addDays(data.date, 7 * dir)
				: addMonths(data.date, dir);

	const title = $derived(
		data.view === 'tag'
			? labelFullDate(data.date)
			: data.view === 'woche'
				? `KW ${isoWeek(data.from)} · ${labelDayMonth(data.from)} – ${labelDayMonth(data.to)}`
				: labelMonthYear(data.date)
	);

	const days = $derived(rangeDays(data.from, data.to));
	const eventsByDay = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- wird in $derived neu erzeugt
		const map = new Map<ISODate, CalendarEvent[]>();
		for (const e of data.events as CalendarEvent[]) {
			for (const d of rangeDays(
				e.date > data.from ? e.date : data.from,
				e.end_date < data.to ? e.end_date : data.to
			)) {
				map.set(d, [...(map.get(d) ?? []), e]);
			}
		}
		return map;
	});
	const phasesByDay = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- wird in $derived neu erzeugt
		const map = new Map<ISODate, CalendarPhase[]>();
		for (const p of data.phases as CalendarPhase[]) {
			for (const d of rangeDays(
				p.start_date > data.from ? p.start_date : data.from,
				p.end_date < data.to ? p.end_date : data.to
			)) {
				map.set(d, [...(map.get(d) ?? []), p]);
			}
		}
		return map;
	});
	const phaseColor = (p: CalendarPhase) => (isPhaseType(p.type) ? PHASES[p.type].color : '#94a3b8');
	const phaseLabel = (p: CalendarPhase) => (isPhaseType(p.type) ? PHASES[p.type].label : p.type);
	const phaseWho = (p: CalendarPhase) => (p.all ? '' : p.athletes.map((a) => a.name).join(', '));
	const currentMonth = $derived(data.date.slice(0, 7));
	const me = $derived(data.user.role === 'athlete' ? data.user.id : undefined);

	function setFilter(key: string, value: string | null) {
		void goto(href({ [key]: value }), { reset: false });
	}
</script>

<svelte:head><title>Kalender · Speed Planner</title></svelte:head>

<header
	class="sticky top-0 z-20 border-b border-border bg-bg/95 pt-safe backdrop-blur md:static md:border-0 md:bg-transparent"
>
	<div class="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 md:px-8 md:py-6">
		<div class="flex items-center justify-between gap-2">
			<h1 class="text-xl font-extrabold tracking-tight md:text-3xl">Kalender</h1>
			<div class="flex items-center gap-1">
				<button
					type="button"
					class="btn-ghost relative min-h-10 px-3"
					onclick={() => (showFilters = !showFilters)}
					aria-expanded={showFilters}
					aria-label="Filter"
				>
					<SlidersHorizontal class="size-5" />
					{#if activeFilters}
						<span
							class="absolute top-1 right-1 grid size-4 place-items-center rounded-full bg-accent text-[10px] font-bold text-accent-contrast"
						>
							{activeFilters}
						</span>
					{/if}
				</button>
				{#if data.date !== data.today}
					<a href={href({ datum: null })} class="btn-secondary min-h-10 px-3 text-sm">Heute</a>
				{/if}
			</div>
		</div>

		<!-- Ansicht -->
		<div class="grid grid-cols-3 gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
			{#each views as v (v.key)}
				<a
					href={href({ ansicht: v.key === 'woche' ? null : v.key })}
					role="tab"
					aria-selected={data.view === v.key}
					class="rounded-lg py-2 text-center text-sm font-semibold transition {data.view === v.key
						? 'bg-surface text-text shadow'
						: 'text-muted'}"
				>
					{v.label}
				</a>
			{/each}
		</div>

		<!-- Zeitraum -->
		<div class="flex items-center justify-between gap-2">
			<a href={href({ datum: step(-1) })} class="btn-ghost min-h-10 px-2" aria-label="Zurück">
				<ChevronLeft class="size-6" />
			</a>
			<p class="truncate text-center font-semibold">{title}</p>
			<a href={href({ datum: step(1) })} class="btn-ghost min-h-10 px-2" aria-label="Weiter">
				<ChevronRight class="size-6" />
			</a>
		</div>

		{#if showFilters}
			<div class="grid gap-2 rounded-xl bg-surface p-3 sm:grid-cols-3">
				{#if data.groups.length > 1}
					<select
						class="input"
						aria-label="Gruppe"
						value={data.filters.groupId ?? ''}
						onchange={(e) => setFilter('gruppe', e.currentTarget.value)}
					>
						<option value="">Alle Gruppen</option>
						{#each data.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
					</select>
				{/if}
				<select
					class="input"
					aria-label="Athlet:in"
					value={data.filters.athleteId ?? ''}
					onchange={(e) => setFilter('athlet', e.currentTarget.value)}
				>
					<option value="">Alle Athlet:innen</option>
					{#each data.athleteOptions as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
				</select>
				<label
					class="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl bg-surface-2 px-3"
				>
					<span class="text-sm font-medium">Nur meine</span>
					<input
						type="checkbox"
						class="size-5 rounded border-border bg-surface text-accent focus:ring-accent"
						checked={data.filters.onlyMine}
						onchange={(e) => setFilter('meine', e.currentTarget.checked ? '1' : null)}
					/>
				</label>
			</div>
		{/if}
	</div>
</header>

<div class="mx-auto max-w-6xl px-4 py-4 md:px-8">
	{#if data.isCoach && !data.groups.length && !data.events.length}
		<EmptyState
			icon={CalendarDays}
			title="Noch keine Gruppe"
			text="Erstell unter Team eine Gruppe und lade Athlet:innen ein – dann kannst du Trainings planen."
		>
			<a href="/team" class="btn-primary">Zum Team</a>
		</EmptyState>
	{:else if data.view === 'monat'}
		<!-- Monatsansicht -->
		<div class="grid grid-cols-7 gap-px overflow-hidden rounded-2xl border border-border bg-border">
			{#each days.slice(0, 7) as d (d)}
				<div class="bg-surface py-2 text-center text-xs font-semibold text-muted">
					{labelWeekdayShort(d)}
				</div>
			{/each}
			{#each days as d (d)}
				{@const list = eventsByDay.get(d) ?? []}
				{@const ph = phasesByDay.get(d) ?? []}
				<a
					href={href({ ansicht: 'tag', datum: d })}
					style={ph.length
						? `background-image: linear-gradient(color-mix(in srgb, ${phaseColor(ph[0])} 12%, transparent), color-mix(in srgb, ${phaseColor(ph[0])} 12%, transparent))`
						: ''}
					class="relative flex min-h-16 flex-col gap-1 bg-surface p-1 transition hover:bg-surface-2 md:min-h-28 md:p-2 {d.slice(
						0,
						7
					) !== currentMonth
						? 'opacity-45'
						: ''}"
				>
					{#if ph.length}
						<span class="absolute inset-x-0 top-0 flex h-1 gap-px">
							{#each ph as p (p.id)}
								<span class="flex-1" style="background-color: {phaseColor(p)}"></span>
							{/each}
						</span>
					{/if}
					<span
						class="time grid size-6 place-items-center rounded-full text-xs font-semibold {d ===
						data.today
							? 'bg-accent text-accent-contrast'
							: ''}"
					>
						{dayOfMonth(d)}
					</span>
					<!-- Handy: Punkte, Laptop: Kurztitel -->
					<div class="flex flex-wrap gap-0.5 md:hidden">
						{#each list.slice(0, 4) as e (e.id)}
							<span class="size-2 rounded-full" style="background-color: {eventStyle(e).color}"
							></span>
						{/each}
					</div>
					<div class="hidden flex-col gap-0.5 md:flex">
						{#each list.slice(0, 3) as e (e.id)}
							{@const st = eventStyle(e)}
							<span
								class="truncate rounded px-1.5 py-0.5 text-[11px] font-medium"
								style="background-color: color-mix(in srgb, {st.color} 22%, transparent)"
							>
								{e.type === 'absence'
									? `${st.label}: ${e.athletes.map((a) => a.name).join(', ')}`
									: `${e.start_time ?? ''} ${e.title || st.label}`}
							</span>
						{/each}
						{#each ph.filter((p) => p.start_date === d || weekdayIndex(d) === 0) as p (p.id)}
							<span class="truncate text-[10px] font-semibold" style="color: {phaseColor(p)}">
								▍{phaseLabel(p)}
							</span>
						{/each}
						{#if list.length > 3}<span class="text-[11px] text-muted">
								+{list.length - 3} weitere
							</span>{/if}
					</div>
				</a>
			{/each}
		</div>
	{:else if data.view === 'woche'}
		<!-- Wochenansicht: Handy als Liste, Laptop als 7 Spalten -->
		<div class="flex flex-col gap-3 lg:grid lg:grid-cols-7 lg:gap-2">
			{#each days as d (d)}
				{@const list = eventsByDay.get(d) ?? []}
				<section class="flex flex-col gap-2 lg:min-h-40 lg:rounded-2xl lg:bg-surface/50 lg:p-2">
					<a
						href={href({ ansicht: 'tag', datum: d })}
						class="flex items-center gap-2 text-sm font-semibold {d === data.today
							? 'text-accent'
							: 'text-muted'}"
					>
						<span class="w-6">{labelWeekdayShort(d)}</span>
						<span
							class="time grid size-7 place-items-center rounded-full {d === data.today
								? 'bg-accent text-accent-contrast'
								: ''}"
						>
							{dayOfMonth(d)}
						</span>
						{#if list.length === 0 && !(phasesByDay.get(d) ?? []).length}
							<span class="font-normal text-muted/60 lg:hidden">–</span>
						{/if}
					</a>
					{#each phasesByDay.get(d) ?? [] as p (p.id)}
						<a
							href="/phase/{p.id}"
							class="flex items-center gap-2 truncate rounded-lg px-2 py-1 text-xs font-semibold"
							style="background-color: color-mix(in srgb, {phaseColor(p)} 20%, transparent)"
						>
							<span class="size-2 shrink-0 rounded-full" style="background-color: {phaseColor(p)}"
							></span>
							<span class="truncate">{phaseLabel(p)}{phaseWho(p) ? ` · ${phaseWho(p)}` : ''}</span>
						</a>
					{/each}
					{#each list as e (e.id)}
						<EventCard event={e} compact={false} highlightId={me} />
					{/each}
				</section>
			{/each}
		</div>
	{:else}
		<!-- Tagesansicht -->
		{@const list = eventsByDay.get(data.date) ?? []}
		{#each phasesByDay.get(data.date) ?? [] as p (p.id)}
			<a
				href="/phase/{p.id}"
				class="mb-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
				style="background-color: color-mix(in srgb, {phaseColor(p)} 20%, transparent)"
			>
				<span class="size-2.5 rounded-full" style="background-color: {phaseColor(p)}"></span>
				Phase: {phaseLabel(p)}{phaseWho(p) ? ` · ${phaseWho(p)}` : ''}
			</a>
		{/each}
		{#if list.length}
			<div class="flex flex-col gap-3">
				{#each list as e (e.id)}<EventCard event={e} highlightId={me} />{/each}
			</div>
		{:else}
			<EmptyState
				icon={CalendarDays}
				title="Nichts geplant"
				text="An diesem Tag gibt es (noch) keine Einträge."
			>
				{#if data.canCreate}
					<a href="/eintrag/neu?datum={data.date}" class="btn-primary">Eintrag anlegen</a>
				{/if}
			</EmptyState>
		{/if}
	{/if}

	<!-- Legende -->
	<div class="mt-6 flex flex-wrap gap-3 text-xs text-muted">
		{#each [...Object.values(CATEGORIES), ...Object.values(ENTRY_TYPES)] as c (c.label)}
			<span class="flex items-center gap-1.5">
				<span class="size-2.5 rounded-full" style="background-color: {c.color}"></span>{c.label}
			</span>
		{/each}
	</div>
	{#if data.phases.length}
		<div class="mt-2 flex flex-wrap gap-3 text-xs text-muted">
			<span>Phasen:</span>
			{#each Object.values(PHASES) as p (p.label)}
				<span class="flex items-center gap-1.5">
					<span class="h-2.5 w-4 rounded-sm" style="background-color: {p.color}"></span>{p.label}
				</span>
			{/each}
		</div>
	{/if}
</div>

{#if data.canCreate}
	<Fab
		href="/eintrag/neu?datum={data.view === 'monat' ? data.today : data.date}"
		label="Neuer Eintrag"
	/>
{/if}
