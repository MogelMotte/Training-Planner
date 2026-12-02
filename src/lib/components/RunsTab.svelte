<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount, tick } from 'svelte';
	import { ChevronDown, Trophy, Video } from '@lucide/svelte';
	import FormError from './FormError.svelte';
	import {
		formatMs,
		RUN_STATUS,
		STATUS_KEYS,
		WALL_PART_KEYS,
		WALL_PARTS,
		assistColor,
		type RunStatus
	} from '#lib/runs.ts';
	import AssistPicker from './AssistPicker.svelte';
	import { savedAssistKg } from '#lib/assist.ts';

	interface Run {
		id: string;
		athlete_id: string;
		athlete_name: string;
		athlete_tag: string;
		number: number;
		status: RunStatus;
		time_ms: number | null;
		reaction_ms: number | null;
		fall_part: string | null;
		lane: string | null;
		note: string | null;
		assist_kg: number | null;
		is_pb: number;
	}

	let {
		runs,
		writable,
		form,
		videoByRun = {}
	}: {
		runs: Run[];
		writable: { id: string; name: string; tag: string }[];
		form: { action?: string; message?: string; runId?: string } | null | undefined;
		videoByRun?: Record<string, string>;
	} = $props();

	// --- Schnelleingabe ---------------------------------------------------------
	// svelte-ignore state_referenced_locally
	let athleteId = $state(writable[0]?.id ?? '');
	let status = $state<RunStatus>('valid');
	let time = $state('');
	let reaction = $state('');
	let fallPart = $state('');
	let lane = $state('');
	let note = $state('');
	let showMore = $state(false);
	// Entlastung bleibt nach dem Speichern an – im Wintertraining läuft man oft mehrere Runs damit
	let assist = $state(false);
	// zuletzt eingestellte Entlastung vorauswählen
	let assistKg = $state(10);
	onMount(() => {
		assistKg = savedAssistKg(assistKg);
	});
	let saving = $state(false);
	let timeInput = $state<HTMLInputElement | null>(null);
	let reactionInput = $state<HTMLInputElement | null>(null);

	const nextNumber = $derived(runs.filter((r) => r.athlete_id === athleteId).length + 1);
	const canWrite = $derived(new Set(writable.map((w) => w.id)));

	const statusStyle: Record<RunStatus, string> = {
		valid: 'bg-success text-white',
		fall: 'bg-amber-500 text-black',
		false_start: 'bg-danger text-white',
		unfinished: 'bg-surface-2 text-text'
	};

	// --- Liste nach Athlet:in -------------------------------------------------------
	/** Feste Farbreihenfolge für Athlet:innen (geprüfte Palette, ohne Orange = Akzentfarbe) */
	const ATHLETE_COLORS = [
		'#338ced',
		'#00a888',
		'#d28e05',
		'#e24d8b',
		'#0aac23',
		'#9887ef',
		'#eb6263'
	];

	const byAthlete = $derived.by(() => {
		const groups: {
			id: string;
			name: string;
			label: string;
			runs: Run[];
			best: number | null;
			avg: number | null;
			falls: number;
			color: string;
		}[] = [];
		for (const r of runs) {
			let g = groups.find((x) => x.id === r.athlete_id);
			if (!g) {
				g = {
					id: r.athlete_id,
					name: r.athlete_name,
					label: `${r.athlete_name}#${r.athlete_tag}`,
					runs: [],
					best: null,
					avg: null,
					falls: 0,
					color: ATHLETE_COLORS[groups.length % ATHLETE_COLORS.length]
				};
				groups.push(g);
			}
			g.runs.push(r);
			if (r.status === 'fall') g.falls++;
			// Läufe mit Entlastung zählen nicht für Tagesbestzeit und Schnitt
			if (
				r.status === 'valid' &&
				r.time_ms !== null &&
				r.assist_kg === null &&
				(g.best === null || r.time_ms < g.best)
			)
				g.best = r.time_ms;
		}
		for (const g of groups) {
			const t = g.runs
				.filter((r) => r.status === 'valid' && r.time_ms !== null && r.assist_kg === null)
				.map((r) => r.time_ms!);
			g.avg = t.length ? Math.round(t.reduce((x, y) => x + y, 0) / t.length) : null;
		}
		return groups;
	});

	/** Rangliste des Tages: schnellste Bestzeit zuerst, ohne gültigen Run am Ende */
	const ranking = $derived(
		[...byAthlete].sort((a, b) => (a.best ?? Infinity) - (b.best ?? Infinity))
	);
	const initials = (name: string) => name.slice(0, 2).toUpperCase();

	// --- Bearbeiten -----------------------------------------------------------------
	let editing = $state<string | null>(null);
	let edit = $state({
		status: 'valid',
		time: '',
		reaction: '',
		fallPart: '',
		lane: '',
		note: '',
		assist: false,
		assistKg: 10
	});

	function startEdit(r: Run) {
		if (!canWrite.has(r.athlete_id)) return;
		if (editing === r.id) {
			editing = null;
			return;
		}
		editing = r.id;
		edit = {
			status: r.status,
			time: r.time_ms !== null ? formatMs(r.time_ms) : '',
			reaction: r.reaction_ms !== null ? formatMs(r.reaction_ms) : '',
			fallPart: r.fall_part ?? '',
			lane: r.lane ?? '',
			note: r.note ?? '',
			assist: r.assist_kg !== null,
			assistKg: r.assist_kg ?? assistKg
		};
	}
</script>

{#if writable.length}
	<form
		method="POST"
		action="?reiter=runs&/addRun"
		class="flex flex-col gap-4 card p-4"
		use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				await update({ reset: false });
				saving = false;
				if (result.type === 'success') {
					time = '';
					reaction = '';
					note = '';
					fallPart = '';
					status = 'valid';
					await tick();
					timeInput?.focus();
				}
			};
		}}
	>
		<div class="flex items-center justify-between">
			<h2 class="text-lg font-extrabold">Run <span class="time">{nextNumber}</span></h2>
			{#if writable.length === 1}
				<span class="text-sm text-muted">{writable[0].name}#{writable[0].tag}</span>
			{/if}
		</div>

		{#if writable.length > 1}
			<div class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
				{#each writable as a (a.id)}
					<button
						type="button"
						class="min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition {athleteId ===
						a.id
							? 'border-accent bg-accent/15 text-accent'
							: 'border-border text-muted'}"
						onclick={() => (athleteId = a.id)}
					>
						{a.name}
					</button>
				{/each}
			</div>
		{/if}
		<input type="hidden" name="athleteId" value={athleteId} />
		<input type="hidden" name="status" value={status} />

		<!-- Status: ein Tipp -->
		<div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Status">
			{#each STATUS_KEYS as key (key)}
				<button
					type="button"
					role="radio"
					aria-checked={status === key}
					class="min-h-12 rounded-xl text-base font-bold transition {status === key
						? statusStyle[key]
						: 'bg-surface-2 text-muted'}"
					onclick={() => (status = key)}
				>
					{RUN_STATUS[key].label}
				</button>
			{/each}
		</div>

		<div class="grid grid-cols-2 gap-3">
			{#if status !== 'fall'}
				<label class="flex flex-col gap-1">
					<span class="label mb-0">Laufzeit (s)</span>
					<input
						bind:this={timeInput}
						class="time h-16 input text-center text-3xl font-bold placeholder:text-muted/30!"
						name="time"
						inputmode="decimal"
						autocomplete="off"
						placeholder="0.000"
						bind:value={time}
						enterkeyhint="next"
						onkeydown={(e) => {
							if (e.key === 'Enter') {
								e.preventDefault();
								reactionInput?.focus();
							}
						}}
					/>
				</label>
			{/if}
			<label class="flex flex-col gap-1 {status === 'fall' ? 'col-span-2' : ''}">
				<span class="label mb-0">Reaktion (s)</span>
				<input
					bind:this={reactionInput}
					class="time h-16 input text-center text-3xl font-bold placeholder:text-muted/30!"
					name="reaction"
					inputmode="decimal"
					autocomplete="off"
					placeholder="0.000"
					bind:value={reaction}
					enterkeyhint="done"
				/>
			</label>
		</div>
		<p class="-mt-2 text-xs text-muted">Tipp: „5130“ wird zu 5.130, „152“ zu 0.152.</p>

		{#if status === 'fall'}
			<fieldset>
				<legend class="label">Wo? (optional)</legend>
				<div class="flex flex-wrap gap-2">
					{#each WALL_PART_KEYS as p (p)}
						<button
							type="button"
							class="min-h-10 rounded-full border px-3 text-sm font-semibold transition {fallPart ===
							p
								? 'border-amber-500 bg-amber-500/15 text-amber-500'
								: 'border-border text-muted'}"
							onclick={() => (fallPart = fallPart === p ? '' : p)}
						>
							{WALL_PARTS[p]}
						</button>
					{/each}
				</div>
			</fieldset>
		{/if}
		<input type="hidden" name="fallPart" value={fallPart} />

		<AssistPicker bind:enabled={assist} bind:kg={assistKg} />

		<button
			type="button"
			class="flex items-center gap-1 self-start text-sm text-muted"
			onclick={() => (showMore = !showMore)}
		>
			<ChevronDown class="size-4 transition {showMore ? 'rotate-180' : ''}" /> Bahn & Notiz
		</button>
		{#if showMore}
			<div class="flex flex-col gap-3">
				<div class="grid grid-cols-2 gap-2">
					{#each ['links', 'rechts'] as l (l)}
						<button
							type="button"
							class="min-h-10 rounded-xl border text-sm font-semibold capitalize {lane === l
								? 'border-accent bg-accent/15 text-accent'
								: 'border-border text-muted'}"
							onclick={() => (lane = lane === l ? '' : l)}
						>
							Bahn {l}
						</button>
					{/each}
				</div>
				<input
					class="input"
					name="note"
					maxlength="200"
					placeholder="Kurze Notiz"
					bind:value={note}
				/>
			</div>
		{/if}
		<input type="hidden" name="lane" value={lane} />
		{#if !showMore}<input type="hidden" name="note" value={note} />{/if}

		{#if form?.action === 'addRun'}<FormError message={form.message} />{/if}
		<button class="btn-primary min-h-14 text-lg" disabled={saving || !athleteId}>
			{saving
				? 'Speichert …'
				: assist
					? `Speichern (${assistKg} kg) & nächster Run`
					: 'Speichern & nächster Run'}
		</button>
	</form>
{/if}

<!-- Alle Runs der Einheit -->
{#if byAthlete.length}
	<div class="flex flex-col gap-3">
		{#if byAthlete.length > 1}
			<section class="overflow-hidden card">
				<h2 class="px-4 pt-3 pb-1 text-sm font-bold">Rangliste heute</h2>
				<table class="w-full text-sm">
					<thead class="text-left text-xs text-muted">
						<tr>
							<th class="py-1.5 pl-4 font-medium">Athlet:in</th>
							<th class="px-2 py-1.5 text-right font-medium">Best</th>
							<th class="px-2 py-1.5 text-right font-medium">Ø</th>
							<th class="py-1.5 pr-4 text-right font-medium">Runs</th>
						</tr>
					</thead>
					<tbody>
						{#each ranking as g, i (g.id)}
							<tr class="border-t border-border">
								<td class="py-2 pl-4">
									<a href="#athlet-{g.id}" class="flex items-center gap-2 font-semibold">
										<span class="time w-4 text-xs text-muted">{g.best === null ? '–' : i + 1}</span>
										<span
											class="grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-bold text-white"
											style="background-color: {g.color}"
										>
											{initials(g.name)}
										</span>
										<span class="truncate">{g.name}</span>
									</a>
								</td>
								<td
									class="time px-2 py-2 text-right font-bold {i === 0 && g.best !== null
										? 'text-accent'
										: ''}"
								>
									{formatMs(g.best)}
								</td>
								<td class="time px-2 py-2 text-right text-muted">{formatMs(g.avg)}</td>
								<td class="time py-2 pr-4 text-right text-muted">
									{g.runs.length}{#if g.falls}<span class="text-amber-500">
											· {g.falls} F
										</span>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</section>
		{/if}

		{#each byAthlete as g (g.id)}
			<section
				id="athlet-{g.id}"
				class="scroll-mt-40 overflow-hidden card border-l-4"
				style="border-left-color: {g.color}"
			>
				<header class="flex items-center gap-3 border-b border-border px-4 py-3">
					<span
						class="grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold text-white"
						style="background-color: {g.color}"
					>
						{initials(g.name)}
					</span>
					<div class="min-w-0 flex-1">
						<p class="truncate font-bold">{g.label}</p>
						<p class="text-xs text-muted">
							{g.runs.length} Run{g.runs.length === 1 ? '' : 's'}{g.falls
								? ` · ${g.falls} Fall`
								: ''}{g.avg !== null ? ` · Ø ${formatMs(g.avg)}` : ''}
						</p>
					</div>
					<div class="text-right">
						<p class="text-[11px] text-muted">Tagesbestzeit</p>
						<p class="time text-lg font-extrabold">{formatMs(g.best)}</p>
					</div>
				</header>
				<div class="flex gap-3 bg-surface-2/50 px-4 py-1.5 text-[11px] font-medium text-muted">
					<span class="w-8">Run</span><span class="w-16">Zeit</span><span class="w-14">
						Reaktion
					</span>
				</div>
				<ul>
					{#each g.runs as r (r.id)}
						<li class="border-b border-border last:border-0">
							<button
								type="button"
								class="flex w-full items-center gap-3 px-4 py-2.5 text-left {canWrite.has(
									r.athlete_id
								)
									? 'hover:bg-surface-2'
									: 'cursor-default'} {r.is_pb ? 'bg-accent/10' : ''}"
								onclick={() => startEdit(r)}
							>
								<span class="time w-8 text-sm text-muted">#{r.number}</span>
								<span
									class="time w-16 text-lg font-bold {r.assist_kg !== null
										? 'text-muted'
										: r.time_ms !== null && r.time_ms === g.best
											? 'text-accent'
											: ''}"
								>
									{r.status === 'fall' ? '–' : formatMs(r.time_ms)}
								</span>
								<span class="time w-14 text-sm text-muted">
									{r.reaction_ms !== null ? formatMs(r.reaction_ms) : ''}
								</span>
								<span class="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1">
									{#if r.is_pb}
										<span
											class="flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-accent-contrast"
										>
											<Trophy class="size-3" /> PB
										</span>
									{/if}
									{#if r.assist_kg !== null}
										<span
											class="time rounded-full px-2 py-0.5 text-xs font-bold text-white"
											style="background-color: {assistColor(r.assist_kg)}"
											title="Mit Entlastung – zählt nicht für Bestzeiten"
										>
											↑{r.assist_kg} kg
										</span>
									{/if}
									{#if r.status !== 'valid'}
										<span
											class="rounded-full px-2 py-0.5 text-xs font-bold {r.status === 'fall'
												? 'bg-amber-500/20 text-amber-500'
												: r.status === 'false_start'
													? 'bg-danger/20 text-danger'
													: 'bg-surface-2 text-muted'}"
										>
											{RUN_STATUS[r.status].label}{r.fall_part
												? ` · ${WALL_PARTS[r.fall_part as keyof typeof WALL_PARTS]}`
												: ''}
										</span>
									{/if}
									{#if videoByRun[r.id]}
										<a
											href="/videos/{videoByRun[r.id]}"
											class="grid size-7 place-items-center rounded-full bg-surface-2 text-text"
											aria-label="Video zu Run {r.number}"
											onclick={(e) => e.stopPropagation()}
										>
											<Video class="size-4" />
										</a>
									{/if}
									{#if r.lane}<span class="text-xs text-muted">
											{r.lane === 'links' ? 'L' : 'R'}
										</span>{/if}
								</span>
							</button>
							{#if r.note && editing !== r.id}<p class="-mt-1 px-4 pb-2 pl-15 text-xs text-muted">
									{r.note}
								</p>{/if}
							{#if editing === r.id}
								<div class="flex flex-col gap-3 bg-surface-2 px-4 py-3">
									<form
										method="POST"
										action="?reiter=runs&/updateRun"
										class="flex flex-col gap-3"
										use:enhance={() =>
											async ({ result, update }) => {
												await update({ reset: false });
												if (result.type === 'success') editing = null;
											}}
									>
										<input type="hidden" name="runId" value={r.id} />
										<input type="hidden" name="status" value={edit.status} />
										<input type="hidden" name="fallPart" value={edit.fallPart} />
										<input type="hidden" name="lane" value={edit.lane} />
										<div class="grid grid-cols-3 gap-2">
											{#each STATUS_KEYS as key (key)}
												<button
													type="button"
													class="min-h-10 rounded-xl text-sm font-bold {edit.status === key
														? statusStyle[key]
														: 'bg-surface text-muted'}"
													onclick={() => (edit.status = key)}
												>
													{RUN_STATUS[key].label}
												</button>
											{/each}
										</div>
										<div class="grid grid-cols-2 gap-2">
											<input
												class="time input bg-surface text-center text-lg"
												name="time"
												inputmode="decimal"
												placeholder="Laufzeit"
												aria-label="Laufzeit"
												disabled={edit.status === 'fall'}
												bind:value={edit.time}
											/>
											<input
												class="time input bg-surface text-center text-lg"
												name="reaction"
												inputmode="decimal"
												placeholder="Reaktion"
												aria-label="Reaktionszeit"
												bind:value={edit.reaction}
											/>
										</div>
										{#if edit.status === 'fall'}
											<div class="flex flex-wrap gap-1.5">
												{#each WALL_PART_KEYS as p (p)}
													<button
														type="button"
														class="min-h-9 rounded-full border px-3 text-xs font-semibold {edit.fallPart ===
														p
															? 'border-amber-500 text-amber-500'
															: 'border-border text-muted'}"
														onclick={() => (edit.fallPart = edit.fallPart === p ? '' : p)}
													>
														{WALL_PARTS[p]}
													</button>
												{/each}
											</div>
										{/if}
										<div class="grid grid-cols-2 gap-2">
											{#each ['links', 'rechts'] as l (l)}
												<button
													type="button"
													class="min-h-9 rounded-xl border text-xs font-semibold {edit.lane === l
														? 'border-accent text-accent'
														: 'border-border text-muted'}"
													onclick={() => (edit.lane = edit.lane === l ? '' : l)}
												>
													Bahn {l}
												</button>
											{/each}
										</div>
										<AssistPicker bind:enabled={edit.assist} bind:kg={edit.assistKg} compact />
										<input
											class="input bg-surface"
											name="note"
											maxlength="200"
											placeholder="Notiz"
											bind:value={edit.note}
										/>
										{#if form?.action === 'updateRun' && form.runId === r.id}<FormError
												message={form.message}
											/>{/if}
										<div class="grid grid-cols-2 gap-2">
											<button type="button" class="btn-secondary" onclick={() => (editing = null)}>
												Abbrechen
											</button>
											<button class="btn-primary">Speichern</button>
										</div>
									</form>
									<form
										method="POST"
										action="?reiter=runs&/deleteRun"
										use:enhance
										onsubmit={(e) => {
											if (!confirm(`Run ${r.number} löschen?`)) e.preventDefault();
										}}
									>
										<input type="hidden" name="runId" value={r.id} />
										<button class="btn-ghost w-full text-danger hover:text-danger">
											Run löschen
										</button>
									</form>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	</div>
{:else}
	<p class="card p-6 text-center text-sm text-muted">Noch keine Runs eingetragen.</p>
{/if}
