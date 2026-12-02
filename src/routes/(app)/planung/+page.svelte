<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import {
		CalendarPlus,
		ChevronDown,
		ChevronUp,
		ClipboardList,
		Dumbbell,
		Minus,
		Mountain,
		Pencil,
		Plus,
		Trash2
	} from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { SECTION_KEYS, SECTIONS } from '#lib/parts.ts';
	import { formatRest, type ExerciseRow } from '#lib/training.ts';
	import {
		MAX_WALL_COUNT,
		WALL_ITEM_KEYS,
		WALL_ITEM_TYPES,
		WALL_NOTE_MAX,
		wallItemLabel,
		type WallItem
	} from '#lib/wall-plan.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Kind = 'kraft' | 'wand';
	// svelte-ignore state_referenced_locally
	let tab = $state<Kind>(data.tab as Kind);
	// svelte-ignore state_referenced_locally
	let library = $state([...data.exercises]);

	const REST_OPTIONS = [30, 45, 60, 90, 120, 150, 180, 240, 300];

	interface Draft {
		kind: Kind;
		id: string | null;
		name: string;
		rows: ExerciseRow[];
		items: WallItem[];
	}
	let draft = $state<Draft | null>(null);
	let error = $state<string | null>(null);
	let saving = $state(false);

	const exName = (id: string) => library.find((e) => e.id === id)?.name ?? 'Übung';

	function defaultRow(last?: ExerciseRow): ExerciseRow {
		const used = new Set(draft?.rows.map((r) => r.exerciseId) ?? []);
		return {
			exerciseId: library.find((e) => !used.has(e.id))?.id ?? library[0]?.id ?? '',
			sets: last?.sets ?? 3,
			reps: last?.reps ?? '8',
			restSeconds: last?.restSeconds ?? 120,
			weightKg: null
		};
	}

	function create() {
		error = null;
		draft =
			tab === 'kraft'
				? { kind: 'kraft', id: null, name: '', rows: [], items: [] }
				: {
						kind: 'wand',
						id: null,
						name: '',
						rows: [],
						items: [{ type: 'lauf', section: null, count: 5, note: null }]
					};
		if (draft.kind === 'kraft') draft.rows = [defaultRow()];
		scrollTo({ top: 0, behavior: 'smooth' });
	}

	function edit(
		kind: Kind,
		p: { id: string; name: string; exercises?: ExerciseRow[]; items?: WallItem[] }
	) {
		error = null;
		draft = {
			kind,
			id: p.id,
			name: p.name,
			rows: structuredClone(p.exercises ?? []),
			items: structuredClone(p.items ?? [])
		};
		scrollTo({ top: 0, behavior: 'smooth' });
	}

	function move<T>(list: T[], i: number, dir: -1 | 1) {
		const j = i + dir;
		if (j < 0 || j >= list.length) return;
		[list[i], list[j]] = [list[j], list[i]];
	}

	async function newExercise(row: ExerciseRow) {
		const name = prompt('Name der neuen Übung')?.trim();
		if (!name) return;
		const res = await fetch('/api/uebungen', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name })
		}).catch(() => null);
		const body = (await res?.json().catch(() => null)) as {
			id?: string;
			name?: string;
			standard?: boolean;
			message?: string;
		} | null;
		if (!res?.ok || !body?.id) {
			error = body?.message ?? 'Übung konnte nicht angelegt werden.';
			return;
		}
		if (!library.some((e) => e.id === body.id))
			library.push({ id: body.id, name: body.name!, standard: !!body.standard });
		row.exerciseId = body.id;
	}

	async function save() {
		if (!draft) return;
		error = null;
		saving = true;
		try {
			const res = await fetch('/api/kraft-vorlagen', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					id: draft.id,
					name: draft.name,
					kind: draft.kind,
					exercises: draft.rows,
					items: draft.items
				})
			});
			const body = (await res.json().catch(() => null)) as { message?: string } | null;
			if (!res.ok) {
				error = body?.message ?? 'Konnte nicht gespeichert werden.';
				return;
			}
			tab = draft.kind;
			draft = null;
			await invalidateAll();
		} catch {
			error = 'Keine Verbindung – bitte nochmal versuchen.';
		} finally {
			saving = false;
		}
	}

	async function remove(id: string, name: string) {
		if (!confirm(`Vorlage „${name}“ löschen?`)) return;
		const res = await fetch(`/api/kraft-vorlagen/${id}`, { method: 'DELETE' }).catch(() => null);
		if (!res?.ok) {
			error = 'Konnte nicht gelöscht werden.';
			return;
		}
		if (draft?.id === id) draft = null;
		await invalidateAll();
	}

	const kraftSummary = (rows: ExerciseRow[]) =>
		rows
			.map((r) => `${exName(r.exerciseId)}${r.sets && r.reps ? ` ${r.sets}×${r.reps}` : ''}`)
			.join(' · ');
</script>

<svelte:head><title>Trainingsplanung · Speed Planner</title></svelte:head>

<PageHeader title="Trainingsplanung" subtitle="Eigene Vorlagen für Kraft und Wand" />

<div class="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4 md:px-8">
	<!-- Reiter -->
	<div class="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
		{#each [{ key: 'kraft', label: 'Kraft', icon: Dumbbell, n: data.kraft.length }, { key: 'wand', label: 'Wand', icon: Mountain, n: data.wand.length }] as t (t.key)}
			{@const Icon = t.icon}
			<button
				type="button"
				role="tab"
				aria-selected={tab === t.key}
				class="flex items-center justify-center gap-2 rounded-lg py-2 text-sm font-semibold transition {tab ===
				t.key
					? 'bg-surface text-text shadow'
					: 'text-muted'}"
				onclick={() => {
					tab = t.key as Kind;
					if (draft && draft.kind !== tab) draft = null;
				}}
			>
				<Icon class="size-4" />
				{t.label}
				{#if t.n}<span class="text-xs text-muted">({t.n})</span>{/if}
			</button>
		{/each}
	</div>

	<!-- Editor -->
	{#if draft}
		<section class="flex flex-col gap-3 card p-4">
			<h2 class="font-bold">
				{draft.id
					? 'Vorlage bearbeiten'
					: draft.kind === 'kraft'
						? 'Neue Kraft-Vorlage'
						: 'Neue Wand-Vorlage'}
			</h2>
			<label class="flex flex-col gap-1.5">
				<span class="label">Name</span>
				<input
					class="input"
					maxlength="40"
					placeholder={draft.kind === 'kraft' ? 'z. B. Kraft 1' : 'z. B. Starts & Parts'}
					bind:value={draft.name}
				/>
			</label>

			{#if draft.kind === 'kraft'}
				{#each draft.rows as row, i (i)}
					<div class="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3">
						<div class="flex items-center gap-2">
							<div class="flex flex-col">
								<button
									type="button"
									class="text-muted disabled:opacity-30"
									aria-label="Nach oben"
									disabled={i === 0}
									onclick={() => move(draft!.rows, i, -1)}
								>
									<ChevronUp class="size-4" />
								</button>
								<button
									type="button"
									class="text-muted disabled:opacity-30"
									aria-label="Nach unten"
									disabled={i === draft.rows.length - 1}
									onclick={() => move(draft!.rows, i, 1)}
								>
									<ChevronDown class="size-4" />
								</button>
							</div>
							<select
								class="input min-w-0 flex-1"
								value={row.exerciseId}
								onchange={(e) => {
									const v = e.currentTarget.value;
									if (v === '__new') {
										e.currentTarget.value = row.exerciseId;
										void newExercise(row);
									} else row.exerciseId = v;
								}}
							>
								{#each library as ex (ex.id)}
									<option value={ex.id}>{ex.name}</option>
								{/each}
								<option value="__new">+ Neue Übung …</option>
							</select>
							<button
								type="button"
								class="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:text-danger"
								aria-label="Übung entfernen"
								onclick={() => draft!.rows.splice(i, 1)}
							>
								<Trash2 class="size-4" />
							</button>
						</div>
						<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
							<label class="flex flex-col gap-1">
								<span class="text-xs text-muted">Sätze</span>
								<input
									class="input text-center"
									type="number"
									min="1"
									max="50"
									bind:value={row.sets}
								/>
							</label>
							<label class="flex flex-col gap-1">
								<span class="text-xs text-muted">Wdh.</span>
								<input class="input text-center" maxlength="12" bind:value={row.reps} />
							</label>
							<label class="flex flex-col gap-1">
								<span class="text-xs text-muted">Pause</span>
								<select class="input" bind:value={row.restSeconds}>
									{#if row.restSeconds !== null && !REST_OPTIONS.includes(row.restSeconds)}
										<option value={row.restSeconds}>{formatRest(row.restSeconds)}</option>
									{/if}
									{#each REST_OPTIONS as r (r)}
										<option value={r}>{formatRest(r)}</option>
									{/each}
								</select>
							</label>
							<label class="flex flex-col gap-1">
								<span class="text-xs text-muted">Gewicht (kg)</span>
								<input
									class="input text-center"
									type="number"
									min="0"
									max="1000"
									step="0.5"
									placeholder="–"
									bind:value={row.weightKg}
								/>
							</label>
						</div>
					</div>
				{/each}
				<button
					type="button"
					class="btn-secondary"
					onclick={() => draft!.rows.push(defaultRow(draft!.rows.at(-1)))}
				>
					<Plus class="size-5" /> Übung hinzufügen
				</button>
			{:else}
				{#each draft.items as item, i (i)}
					<div class="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3">
						<div class="flex items-center gap-2">
							<div class="flex flex-col">
								<button
									type="button"
									class="text-muted disabled:opacity-30"
									aria-label="Nach oben"
									disabled={i === 0}
									onclick={() => move(draft!.items, i, -1)}
								>
									<ChevronUp class="size-4" />
								</button>
								<button
									type="button"
									class="text-muted disabled:opacity-30"
									aria-label="Nach unten"
									disabled={i === draft.items.length - 1}
									onclick={() => move(draft!.items, i, 1)}
								>
									<ChevronDown class="size-4" />
								</button>
							</div>
							<div class="grid min-w-0 flex-1 grid-cols-3 gap-1 rounded-lg bg-surface p-1">
								{#each WALL_ITEM_KEYS as k (k)}
									<button
										type="button"
										class="truncate rounded-md py-1.5 text-xs font-semibold transition sm:text-sm {item.type ===
										k
											? 'bg-accent text-accent-contrast'
											: 'text-muted'}"
										onclick={() => {
											item.type = k;
											item.section = k === 'part' ? (item.section ?? 'start') : null;
										}}
									>
										{WALL_ITEM_TYPES[k].label}
									</button>
								{/each}
							</div>
							<button
								type="button"
								class="grid size-9 shrink-0 place-items-center rounded-lg text-muted hover:text-danger"
								aria-label="Baustein entfernen"
								onclick={() => draft!.items.splice(i, 1)}
							>
								<Trash2 class="size-4" />
							</button>
						</div>
						{#if item.type === 'part'}
							<div class="flex flex-wrap gap-2">
								{#each SECTION_KEYS as sec (sec)}
									<button
										type="button"
										class="rounded-full border px-3 py-1 text-sm font-semibold transition"
										style={item.section === sec
											? `border-color: ${SECTIONS[sec].color}; background-color: color-mix(in srgb, ${SECTIONS[sec].color} 18%, transparent); color: ${SECTIONS[sec].color}`
											: ''}
										onclick={() => (item.section = sec)}
									>
										{SECTIONS[sec].label}
										<span class="text-xs font-normal opacity-70">({SECTIONS[sec].hint})</span>
									</button>
								{/each}
							</div>
						{/if}
						<div class="flex items-center gap-3">
							<span class="text-sm text-muted">Anzahl</span>
							<div class="flex items-center gap-1">
								<button
									type="button"
									class="grid size-9 place-items-center rounded-lg bg-surface"
									aria-label="Weniger"
									onclick={() => (item.count = Math.max(1, item.count - 1))}
								>
									<Minus class="size-4" />
								</button>
								<span class="time w-10 text-center text-lg font-extrabold">{item.count}</span>
								<button
									type="button"
									class="grid size-9 place-items-center rounded-lg bg-surface"
									aria-label="Mehr"
									onclick={() => (item.count = Math.min(MAX_WALL_COUNT, item.count + 1))}
								>
									<Plus class="size-4" />
								</button>
							</div>
						</div>
						<input
							class="input min-h-10 py-1 text-sm"
							maxlength={WALL_NOTE_MAX}
							placeholder="Notiz (optional), z. B. mit Entlastung, volle Pause"
							value={item.note ?? ''}
							oninput={(e) => (item.note = e.currentTarget.value || null)}
						/>
						<p class="text-xs text-muted">= {wallItemLabel(item)}</p>
					</div>
				{/each}
				<button
					type="button"
					class="btn-secondary"
					onclick={() =>
						draft!.items.push({ type: 'part', section: 'start', count: 3, note: null })}
				>
					<Plus class="size-5" /> Baustein hinzufügen
				</button>
			{/if}

			<FormError message={error} />
			<div class="grid grid-cols-2 gap-2">
				<button type="button" class="btn-secondary" onclick={() => (draft = null)}>
					Abbrechen
				</button>
				<button type="button" class="btn-primary" disabled={saving} onclick={save}>
					{saving ? 'Speichert …' : 'Speichern'}
				</button>
			</div>
		</section>
	{:else}
		<button type="button" class="btn-primary" onclick={create}>
			<Plus class="size-5" />
			{tab === 'kraft' ? 'Neue Kraft-Vorlage' : 'Neue Wand-Vorlage'}
		</button>
		<FormError message={error} />
	{/if}

	<!-- Liste -->
	{#if tab === 'kraft'}
		{#each data.kraft as p (p.id)}
			<article class="flex flex-col gap-2 card p-4">
				<div class="flex items-start justify-between gap-2">
					<div class="min-w-0">
						<h3 class="truncate font-bold">{p.name}</h3>
						<p class="text-xs text-muted">
							{p.exercises.length} Übung{p.exercises.length === 1 ? '' : 'en'}
						</p>
					</div>
					<div class="flex shrink-0 gap-1">
						<button
							type="button"
							class="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
							aria-label="Bearbeiten"
							onclick={() => edit('kraft', p)}
						>
							<Pencil class="size-4" />
						</button>
						<button
							type="button"
							class="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger"
							aria-label="Löschen"
							onclick={() => remove(p.id, p.name)}
						>
							<Trash2 class="size-4" />
						</button>
					</div>
				</div>
				<p class="text-sm">{kraftSummary(p.exercises)}</p>
				<a href="/eintrag/neu/training?vorlage={p.id}" class="btn-secondary min-h-10 text-sm">
					<CalendarPlus class="size-4" /> Training damit planen
				</a>
			</article>
		{:else}
			{#if !draft}
				<div class="flex flex-col items-center gap-2 card px-6 py-10 text-center">
					<ClipboardList class="size-8 text-accent" />
					<p class="font-semibold">Noch keine Kraft-Vorlagen</p>
					<p class="text-sm text-muted">
						Stell Übungen mit Sätzen, Wiederholungen und Pausen zusammen – beim Planen reicht dann
						ein Tipp.
					</p>
				</div>
			{/if}
		{/each}
	{:else}
		{#each data.wand as p (p.id)}
			<article class="flex flex-col gap-2 card p-4">
				<div class="flex items-start justify-between gap-2">
					<div class="min-w-0">
						<h3 class="truncate font-bold">{p.name}</h3>
						<p class="text-xs text-muted">
							{p.items.length} Baustein{p.items.length === 1 ? '' : 'e'}
						</p>
					</div>
					<div class="flex shrink-0 gap-1">
						<button
							type="button"
							class="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-text"
							aria-label="Bearbeiten"
							onclick={() => edit('wand', p)}
						>
							<Pencil class="size-4" />
						</button>
						<button
							type="button"
							class="grid size-9 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-danger"
							aria-label="Löschen"
							onclick={() => remove(p.id, p.name)}
						>
							<Trash2 class="size-4" />
						</button>
					</div>
				</div>
				<ul class="flex flex-col gap-1 text-sm">
					{#each p.items as item, i (i)}
						<li class="flex items-center gap-2">
							<span
								class="size-2 shrink-0 rounded-full"
								style="background-color: {item.type === 'part' && item.section
									? SECTIONS[item.section].color
									: 'var(--accent)'}"
							></span>
							{wallItemLabel(item)}
						</li>
					{/each}
				</ul>
				<a href="/eintrag/neu/training?vorlage={p.id}" class="btn-secondary min-h-10 text-sm">
					<CalendarPlus class="size-4" /> Training damit planen
				</a>
			</article>
		{:else}
			{#if !draft}
				<div class="flex flex-col items-center gap-2 card px-6 py-10 text-center">
					<ClipboardList class="size-8 text-accent" />
					<p class="font-semibold">Noch keine Wand-Vorlagen</p>
					<p class="text-sm text-muted">
						Bau dir Pläne aus Bausteinen wie „5× Ganzer Lauf“, „6× Start“ oder „4× Part Oben“.
					</p>
				</div>
			{/if}
		{/each}
	{/if}
</div>
