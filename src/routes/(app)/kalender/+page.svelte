<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { CalendarDays, ChevronLeft, ChevronRight } from '@lucide/svelte';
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

	/** Handy-Monatsansicht: Tag antippen zeigt dessen Einträge darunter statt die Tagesansicht. */
	function selectDay(e: MouseEvent, d: ISODate) {
		if (!window.matchMedia('(max-width: 767px)').matches) return;
		e.preventDefault();
		void goto(href({ datum: d }), { reset: false, replace: true });
	}

	/** „Neuer Eintrag“ übernimmt die im Kalender gewählte Gruppe/Athlet:in. */
	function newHref(date: string) {
		const gruppe = data.filters.groupId ?? 'alle';
		const athlet = data.filters.athleteId ?? 'alle';
		return `/eintrag/neu?datum=${date}&gruppe=${gruppe}&athlet=${athlet}`;
	}
</script>

<svelte:head><title>Kalender · Speed Planner</title></svelte:head>

<header
	class="sticky top-0 z-20 border-b border-border bg-bg/95 pt-safe backdrop-blur md:static md:border-0 md:bg-transparent"
>
	<div class="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-2 md:gap-3 md:px-8 md:py-6">
		<div class="flex items-center gap-3">
			<h1 class="text-xl font-extrabold tracking-tight md:text-3xl">Kalender</h1>
			<!-- Ansicht -->
			<div
				class="ml-auto grid w-52 grid-cols-3 gap-0.5 rounded-xl bg-surface-2 p-0.5 md:w-72 md:p-1"
				role="tablist"
			>
				{#each views as v (v.key)}
					<a
						href={href({ ansicht: v.key })}
						role="tab"
						aria-selected={data.view === v.key}
						class="rounded-lg py-1.5 text-center text-sm font-semibold transition md:py-2 {data.view ===
						v.key
							? 'bg-surface text-text shadow'
							: 'text-muted'}"
					>
						{v.label}
					</a>
				{/each}
			</div>
		</div>

		<!-- Filter: immer sichtbar, kompakt in einer Zeile -->
		<div
			class="grid items-center gap-2 {data.groups.length > 1
				? 'grid-cols-[1fr_1fr_auto]'
				: 'grid-cols-[1fr_auto]'} md:max-w-2xl"
		>
			{#if data.groups.length > 1}
				<select
					class="input min-h-9 min-w-0 truncate py-1 pr-7 pl-2.5 text-sm {data.filters.groupId
						? 'border-accent text-accent'
						: ''}"
					aria-label="Gruppe"
					value={data.filters.groupId ?? ''}
					onchange={(e) => setFilter('gruppe', e.currentTarget.value || 'alle')}
				>
					<option value="">Alle Gruppen</option>
					{#each data.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
				</select>
			{/if}
			<select
				class="input min-h-9 min-w-0 truncate py-1 pr-7 pl-2.5 text-sm {data.filters.athleteId
					? 'border-accent text-accent'
					: ''}"
				aria-label="Athlet:in"
				value={data.filters.athleteId ?? ''}
				onchange={(e) => setFilter('athlet', e.currentTarget.value || 'alle')}
			>
				<option value="">Alle Athlet:innen</option>
				{#each data.athleteOptions as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
			</select>
			<button
				type="button"
				role="switch"
				aria-checked={data.filters.onlyMine}
				class="min-h-9 rounded-xl border px-3 text-sm font-semibold whitespace-nowrap transition {data
					.filters.onlyMine
					? 'border-accent bg-accent/15 text-accent'
					: 'border-border bg-surface-2 text-muted'}"
				onclick={() => setFilter('meine', data.filters.onlyMine ? '0' : '1')}
			>
				Meine
			</button>
		</div>

		<!-- Zeitraum -->
		<div class="-mx-2 flex items-center gap-1">
			<a href={href({ datum: step(-1) })} class="btn-ghost min-h-9 px-2" aria-label="Zurück">
				<ChevronLeft class="size-5" />
			</a>
			<p class="min-w-0 flex-1 truncate text-center text-[15px] font-semibold md:text-base">
				{title}
			</p>
			{#if data.date !== data.today}
				<a href={href({ datum: null })} class="btn-secondary min-h-8 px-2.5 text-xs">Heute</a>
			{/if}
			<a href={href({ datum: step(1) })} class="btn-ghost min-h-9 px-2" aria-label="Weiter">
				<ChevronRight class="size-5" />
			</a>
		</div>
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
					onclick={(e) => selectDay(e, d)}
					style={ph.length ? `--phase: ${phaseColor(ph[0])}` : ''}
					class="relative flex min-h-14 flex-col items-center gap-1 bg-surface p-1 transition hover:bg-surface-2 md:min-h-28 md:items-stretch md:p-2 {ph.length
						? 'md:bg-[color-mix(in_srgb,var(--phase)_12%,var(--color-surface))]'
						: ''} {d === data.date && d !== data.today
						? 'ring-2 ring-accent ring-inset md:ring-0'
						: ''} {d.slice(0, 7) !== currentMonth ? 'opacity-45' : ''}"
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
					<div class="flex flex-wrap justify-center gap-0.5 md:hidden">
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
		<!-- Handy: Einträge des gewählten Tags direkt unter dem Monat -->
		{@const sel = eventsByDay.get(data.date) ?? []}
		<section class="mt-4 flex flex-col gap-2 md:hidden">
			<h2 class="text-sm font-semibold text-muted">{labelFullDate(data.date)}</h2>
			{#each phasesByDay.get(data.date) ?? [] as p (p.id)}
				<a
					href="/phase/{p.id}"
					class="flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"
					style="background-color: color-mix(in srgb, {phaseColor(p)} 16%, transparent)"
				>
					<span class="size-2.5 rounded-full" style="background-color: {phaseColor(p)}"></span>
					Phase: {phaseLabel(p)}
				</a>
			{/each}
			{#each sel as e (e.id)}<EventCard event={e} highlightId={me} />{/each}
			{#if !sel.length}
				<p
					class="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted"
				>
					Nichts geplant – tipp auf einen anderen Tag.
				</p>
			{/if}
		</section>
	{:else if data.view === 'woche'}
		<!-- Wochenansicht: Handy als Liste, Laptop als 7 Spalten -->
		{#if data.phases.length}
			<!-- Handy: Phasen einmal oben statt an jedem Tag -->
			<div class="mb-3 flex flex-col gap-1.5 lg:hidden">
				{#each data.phases as CalendarPhase[] as p (p.id)}
					<a
						href="/phase/{p.id}"
						class="flex items-center gap-2 rounded-xl px-3 py-2 text-sm"
						style="background-color: color-mix(in srgb, {phaseColor(p)} 16%, transparent)"
					>
						<span class="size-2.5 shrink-0 rounded-full" style="background-color: {phaseColor(p)}"
						></span>
						<span class="min-w-0 flex-1 truncate">
							<span class="font-semibold">Phase: {phaseLabel(p)}</span>
							{#if phaseWho(p)}<span class="text-muted"> · {phaseWho(p)}</span>{/if}
						</span>
						<span class="time shrink-0 text-xs text-muted">
							{labelDayMonth(p.start_date)} – {labelDayMonth(p.end_date)}
						</span>
					</a>
				{/each}
			</div>
		{/if}
		<div class="flex flex-col gap-2 lg:grid lg:grid-cols-7 lg:gap-2">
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
						{#if list.length === 0}
							<span class="font-normal text-muted/60 lg:hidden">frei</span>
						{/if}
					</a>
					{#each phasesByDay.get(d) ?? [] as p (p.id)}
						<a
							href="/phase/{p.id}"
							class="hidden items-center gap-2 truncate rounded-lg px-2 py-1 text-xs font-semibold lg:flex"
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
					<a href={newHref(data.date)} class="btn-primary">Eintrag anlegen</a>
				{/if}
			</EmptyState>
		{/if}
	{/if}

	<!-- Legende: Handy zum Aufklappen, Laptop immer sichtbar -->
	<details class="group mt-6 md:hidden">
		<summary class="cursor-pointer list-none text-sm font-medium text-muted">
			<span class="underline-offset-2 group-open:underline">Farben erklärt</span>
		</summary>
		<div class="mt-2">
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
							<span class="h-2.5 w-4 rounded-sm" style="background-color: {p.color}"
							></span>{p.label}
						</span>
					{/each}
				</div>
			{/if}
		</div>
	</details>
	<div class="hidden md:block">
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
</div>

{#if data.canCreate}
	<Fab href={newHref(data.date)} label="Neuer Eintrag" />
{/if}
