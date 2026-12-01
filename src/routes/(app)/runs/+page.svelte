<script lang="ts">
	import { goto } from '$app/navigation';
	import { Timer, Trophy, UserPlus } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import AssistChart from '#lib/components/AssistChart.svelte';
	import TimeChart from '#lib/components/TimeChart.svelte';
	import { labelShortDate } from '#lib/dates.ts';
	import { assistColor, formatMs, RUN_STATUS, WALL_PART_KEYS, WALL_PARTS } from '#lib/runs.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const periods = [
		{ key: '30', label: '30 Tage' },
		{ key: '90', label: '90 Tage' },
		{ key: '365', label: '1 Jahr' },
		{ key: 'alle', label: 'Alle' }
	];

	function link(changes: Record<string, string>) {
		const params = new URLSearchParams({
			...(data.athlete && data.athletes.length ? { athlet: data.athlete.id } : {}),
			zeitraum: data.period,
			...changes
		});
		return `/runs?${params.toString()}`;
	}

	const s = $derived(data.stats);
	const pbDates = $derived(new Set(s?.pbs.map((p) => p.date) ?? []));
	const pct = (v: number | null) => (v === null ? '–' : `${Math.round(v * 100)}\u202F%`);
	const fallParts = $derived(
		s
			? [
					...WALL_PART_KEYS.map((k) => ({ label: WALL_PARTS[k], n: s.fallsByPart[k] ?? 0 })),
					...(s.fallsByPart['unbekannt']
						? [{ label: 'Ohne Angabe', n: s.fallsByPart['unbekannt'] }]
						: [])
				]
			: []
	);
	const maxFalls = $derived(Math.max(1, ...fallParts.map((f) => f.n)));

	// Diagramm: ohne oder mit Entlastung; bei „mit“ lassen sich Gewichte ein-/ausblenden
	let chartMode = $state<'normal' | 'assist'>('normal');
	let hiddenKg = $state<number[]>([]);
	const assistKgs = $derived(s?.assistByKg.map((a) => a.kg) ?? []);
	const assistPoints = $derived((s?.assistDaily ?? []).filter((p) => !hiddenKg.includes(p.kg)));
	function toggleKg(kg: number) {
		hiddenKg = hiddenKg.includes(kg) ? hiddenKg.filter((k) => k !== kg) : [...hiddenKg, kg];
	}
</script>

<svelte:head><title>Runs · Speed Planner</title></svelte:head>

<PageHeader
	title="Runs"
	subtitle={data.athlete ? `Statistik · ${data.athlete.label}` : 'Statistik'}
/>

<div class="mx-auto flex max-w-4xl flex-col gap-4 px-4 py-4 md:px-8">
	{#if !data.athlete}
		<EmptyState
			icon={UserPlus}
			title="Noch keine Athlet:innen"
			text="Sobald Athlet:innen mit dir verbunden sind, siehst du hier ihre Statistik."
		>
			<a href="/team" class="btn-primary">Zum Team</a>
		</EmptyState>
	{:else}
		<!-- Filter: eine Zeile oberhalb -->
		<div class="flex flex-wrap items-center gap-2">
			{#if data.athletes.length}
				<select
					class="input w-auto min-w-48 flex-1 sm:flex-none"
					aria-label="Athlet:in"
					value={data.athlete.id}
					onchange={(e) => goto(link({ athlet: e.currentTarget.value }))}
				>
					{#each data.athletes as a (a.id)}<option value={a.id}>{a.label}</option>{/each}
				</select>
			{/if}
			<div class="flex gap-1 rounded-xl bg-surface-2 p-1">
				{#each periods as p (p.key)}
					<a
						href={link({ zeitraum: p.key })}
						data-sveltekit-noscroll
						class="rounded-lg px-3 py-1.5 text-sm font-semibold {data.period === p.key
							? 'bg-surface text-text shadow'
							: 'text-muted'}"
					>
						{p.label}
					</a>
				{/each}
			</div>
		</div>

		{#if !s || s.total === 0}
			<EmptyState
				icon={Timer}
				title="Keine Runs im Zeitraum"
				text="Runs trägst du in einer Wand-Einheit im Reiter „Runs“ ein."
			/>
		{:else}
			<!-- Kennzahlen -->
			<div class="grid grid-cols-2 gap-3 md:grid-cols-4">
				<div
					class="col-span-2 flex items-center gap-4 card p-4 md:col-span-1 md:flex-col md:items-start md:gap-1"
				>
					<div class="flex items-center gap-2 text-sm text-muted">
						<Trophy class="size-4 text-accent" /> Bestzeit (PB)
					</div>
					<p class="time text-4xl font-extrabold text-accent">{formatMs(s.pb?.time_ms)}</p>
					{#if s.pb}<a
							href="/einheit/{s.pb.event_id}?reiter=runs"
							class="text-xs text-muted underline"
						>
							{labelShortDate(s.pb.date)}
						</a>{/if}
				</div>
				<div class="card p-4">
					<p class="text-sm text-muted">Ø Zeit</p>
					<p class="time text-2xl font-bold">{formatMs(s.avgTime)}</p>
					<p class="text-xs text-muted">
						{s.validCount} gültige Runs{s.assistedCount
							? ` · ${s.assistedCount} mit Entlastung extra`
							: ''}
					</p>
				</div>
				<div class="card p-4">
					<p class="text-sm text-muted">Reaktion</p>
					<p class="time text-2xl font-bold">{formatMs(s.bestReaction)}</p>
					<p class="text-xs text-muted">Ø <span class="time">{formatMs(s.avgReaction)}</span></p>
				</div>
				<div class="col-span-2 card p-4 md:col-span-1">
					<p class="text-sm text-muted">Fall-Quote</p>
					<p class="time text-2xl font-bold">{pct(s.fallRate)}</p>
					<p class="text-xs text-muted">
						{s.fallCount} von {s.total} Runs{s.falseStartCount
							? ` · ${s.falseStartCount} Fehlstart${s.falseStartCount === 1 ? '' : 's'}`
							: ''}
					</p>
				</div>
			</div>

			<!-- Verlauf -->
			<section class="card p-4">
				<div class="mb-1 flex flex-wrap items-center justify-between gap-2">
					<h2 class="font-bold">
						{chartMode === 'normal' ? 'Verlauf der Tagesbestzeiten' : 'Verlauf mit Entlastung'}
					</h2>
					{#if s.assistedCount}
						<div class="flex gap-1 rounded-xl bg-surface-2 p-1 text-sm" role="tablist">
							<button
								type="button"
								role="tab"
								aria-selected={chartMode === 'normal'}
								class="rounded-lg px-3 py-1 font-semibold {chartMode === 'normal'
									? 'bg-surface text-text shadow'
									: 'text-muted'}"
								onclick={() => (chartMode = 'normal')}
							>
								Ohne Entlastung
							</button>
							<button
								type="button"
								role="tab"
								aria-selected={chartMode === 'assist'}
								class="rounded-lg px-3 py-1 font-semibold {chartMode === 'assist'
									? 'bg-surface text-text shadow'
									: 'text-muted'}"
								onclick={() => (chartMode = 'assist')}
							>
								Mit Entlastung
							</button>
						</div>
					{/if}
				</div>

				{#if chartMode === 'normal'}
					<p class="mb-3 text-xs text-muted">
						Schnellere Zeiten liegen oben. Gefüllte Punkte = neue persönliche Bestzeit. Läufe mit
						Entlastung zählen hier nicht.
					</p>
					{#if s.daily.length}
						<TimeChart points={s.daily} {pbDates} />
					{:else}
						<p class="text-sm text-muted">Noch keine gültigen Runs ohne Entlastung.</p>
					{/if}
				{:else}
					<p class="mb-3 text-xs text-muted">
						Eine Linie pro Gewicht (Tagesbestzeit) – so vergleichst du nur Läufe mit gleicher
						Entlastung. Blau = wenig, Rot = viel Gewicht. Tippe ein Gewicht, um es aus- oder
						einzublenden.
					</p>
					<div class="mb-3 flex flex-wrap gap-1.5">
						{#each assistKgs as kg (kg)}
							{@const on = !hiddenKg.includes(kg)}
							<button
								type="button"
								class="time flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-bold transition {on
									? ''
									: 'border-border text-muted opacity-60'}"
								style={on
									? `border-color: ${assistColor(kg)}; background-color: color-mix(in srgb, ${assistColor(kg)} 15%, transparent)`
									: ''}
								aria-pressed={on}
								onclick={() => toggleKg(kg)}
							>
								<span class="size-2.5 rounded-full" style="background-color: {assistColor(kg)}"
								></span>
								{kg} kg
							</button>
						{/each}
					</div>
					{#if assistPoints.length}
						<AssistChart points={assistPoints} />
					{:else}
						<p class="text-sm text-muted">Kein Gewicht ausgewählt.</p>
					{/if}
					<!-- Überblick pro Gewicht -->
					<table class="mt-4 w-full text-sm">
						<thead class="text-left text-xs text-muted">
							<tr>
								<th class="py-1.5 font-medium">Entlastung</th>
								<th class="px-2 py-1.5 text-right font-medium">Best</th>
								<th class="px-2 py-1.5 text-right font-medium">Ø</th>
								<th class="py-1.5 text-right font-medium">Runs</th>
							</tr>
						</thead>
						<tbody>
							{#each s.assistByKg as a (a.kg)}
								<tr class="border-t border-border">
									<td class="py-2">
										<span class="time flex items-center gap-2 font-bold">
											<span
												class="size-2.5 rounded-full"
												style="background-color: {assistColor(a.kg)}"
											></span>
											{a.kg} kg
										</span>
									</td>
									<td class="time px-2 py-2 text-right font-bold">{formatMs(a.best)}</td>
									<td class="time px-2 py-2 text-right text-muted">{formatMs(a.avg)}</td>
									<td class="time py-2 text-right text-muted">{a.count}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
			</section>

			<div class="grid gap-4 md:grid-cols-2">
				<!-- Falls pro Wandpart -->
				<section class="card p-4">
					<h2 class="mb-3 font-bold">Falls pro Wandpart</h2>
					{#if s.fallCount}
						<ul class="flex flex-col gap-2">
							{#each fallParts as f (f.label)}
								<li class="grid grid-cols-[7rem_1fr_2rem] items-center gap-2 text-sm">
									<span class="truncate text-muted">{f.label}</span>
									<span class="h-3 rounded-r bg-surface-2">
										{#if f.n}
											<span
												class="block h-3 rounded-r bg-amber-500"
												style="width: {(f.n / maxFalls) * 100}%"
												title="{f.label}: {f.n}"
											></span>
										{/if}
									</span>
									<span class="time text-right font-semibold">{f.n}</span>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-sm text-muted">Keine Falls im Zeitraum. 💪</p>
					{/if}
				</section>

				<!-- Neue PBs -->
				<section class="card p-4">
					<h2 class="mb-3 font-bold">Neue Bestzeiten</h2>
					{#if s.pbs.length}
						<ul class="flex flex-col gap-1">
							{#each [...s.pbs].reverse() as pb (pb.date + pb.time_ms)}
								<li>
									<a
										href="/einheit/{pb.event_id}?reiter=runs"
										class="flex items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-2"
									>
										<span class="text-sm text-muted">{labelShortDate(pb.date)}</span>
										<span class="time flex items-center gap-1 font-bold text-accent">
											<Trophy class="size-4" />{formatMs(pb.time_ms)}
										</span>
									</a>
								</li>
							{/each}
						</ul>
					{:else}
						<p class="text-sm text-muted">Im Zeitraum keine neue PB.</p>
					{/if}
				</section>
			</div>

			<!-- Tabelle: letzte Runs -->
			<section class="overflow-hidden card">
				<h2 class="px-4 pt-4 font-bold">Letzte Runs</h2>
				<table class="mt-2 w-full text-sm">
					<thead class="text-left text-xs text-muted">
						<tr>
							<th class="px-4 py-2 font-medium">Datum</th>
							<th class="px-2 py-2 text-right font-medium">Zeit</th>
							<th class="px-2 py-2 text-right font-medium">Reaktion</th>
							<th class="px-4 py-2 text-right font-medium">Status</th>
						</tr>
					</thead>
					<tbody>
						{#each data.recent as r (r.id)}
							<tr class="border-t border-border {r.is_pb ? 'bg-accent/10' : ''}">
								<td class="px-4 py-2">
									<a href="/einheit/{r.event_id}?reiter=runs" class="hover:text-accent">
										{labelShortDate(r.date)}
									</a>
								</td>
								<td class="time px-2 py-2 text-right font-semibold">
									{r.status === 'fall' ? '–' : formatMs(r.time_ms)}
									{#if r.assist_kg !== null}
										<span
											class="ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold text-white"
											style="background-color: {assistColor(r.assist_kg)}"
											title="Mit Entlastung"
										>
											↑{r.assist_kg}
										</span>
									{/if}
								</td>
								<td class="time px-2 py-2 text-right text-muted">{formatMs(r.reaction_ms)}</td>
								<td class="px-4 py-2 text-right text-xs">
									{#if r.is_pb}<span class="font-bold text-accent">PB</span>
									{:else}{RUN_STATUS[r.status].label}{r.fall_part
											? ` · ${WALL_PARTS[r.fall_part]}`
											: ''}{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}
	{/if}
</div>
