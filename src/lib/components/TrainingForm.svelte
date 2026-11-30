<script lang="ts">
	import { enhance } from '$app/forms';
	import { CalendarPlus, Plus, Trash2, X } from '@lucide/svelte';
	import { CATEGORIES, CATEGORY_KEYS } from '#lib/categories.ts';
	import { addDays, isISODate } from '#lib/dates.ts';
	import type { ExerciseRow, TrainingValues } from '#lib/training.ts';
	import FormError from './FormError.svelte';

	interface Option {
		id: string;
		label: string;
	}

	let {
		mode,
		values,
		groups,
		connected,
		exercises: initialExercises,
		defaults = {},
		error,
		cancelHref
	}: {
		mode: 'create' | 'edit';
		values: TrainingValues;
		groups: { id: string; name: string; athletes: Option[] }[];
		connected: Option[];
		exercises: { id: string; name: string; standard: boolean }[];
		/** Zuletzt verwendete Werte pro Übung (Sätze, Wdh., Pause, Gewicht) */
		defaults?: Record<string, ExerciseRow>;
		error?: string | null;
		cancelHref: string;
	} = $props();

	// Formularzustand (startet mit den übergebenen Werten)
	// svelte-ignore state_referenced_locally
	let v = $state(structuredClone($state.snapshot(values)));
	// svelte-ignore state_referenced_locally
	let library = $state([...initialExercises]);
	let extraDates = $state<string[]>([]);
	let saving = $state(false);

	type Row = ExerciseRow & { key: number; restUnit?: 's' | 'min' };
	let nextKey = 0;
	/** Minuten anzeigen, wenn die Pause ganze/halbe Minuten ab 1 min sind */
	const unitFor = (sec: number | null): 's' | 'min' =>
		sec !== null && sec >= 60 && sec % 30 === 0 ? 'min' : 's';
	let rows = $state<Row[]>(
		v.exercises.map((e) => ({ ...e, key: nextKey++, restUnit: unitFor(e.restSeconds) }))
	);

	const WEIGHT_STEP = 2.5;

	function restDisplay(row: Row) {
		if (row.restSeconds === null) return '';
		if (row.restUnit === 'min')
			return String(Math.round((row.restSeconds / 60) * 100) / 100).replace('.', ',');
		return String(row.restSeconds);
	}

	function restFromInput(value: string, unit: 's' | 'min') {
		const n = Number(value.trim().replace(',', '.'));
		if (!value.trim() || !Number.isFinite(n)) return null;
		return Math.round(unit === 'min' ? n * 60 : n);
	}

	function parseKg(value: string) {
		const n = Number(value.trim().replace(',', '.'));
		return !value.trim() || !Number.isFinite(n) ? null : n;
	}

	function stepWeight(row: Row, dir: 1 | -1) {
		const current = row.weightKg ?? 0;
		// auf die nächste 2,5-kg-Stufe springen
		const next =
			dir > 0
				? Math.floor(current / WEIGHT_STEP + 1e-9) * WEIGHT_STEP + WEIGHT_STEP
				: Math.ceil(current / WEIGHT_STEP - 1e-9) * WEIGHT_STEP - WEIGHT_STEP;
		row.weightKg = Math.max(0, Math.round(next * 100) / 100);
	}

	/** Werte vom letzten Mal für eine Übung übernehmen (falls vorhanden). */
	function applyDefaults(row: Row, exerciseId: string) {
		const d = defaults[exerciseId];
		if (!d) return;
		row.sets = d.sets;
		row.reps = d.reps;
		row.restSeconds = d.restSeconds;
		row.weightKg = d.weightKg;
		row.restUnit = unitFor(d.restSeconds);
	}

	const group = $derived(groups.find((g) => g.id === v.groupId) ?? null);
	const athleteOptions = $derived(group ? group.athletes : connected);
	const isKraft = $derived(v.category === 'kraft');

	// Beim Gruppenwechsel ungültige Auswahl entfernen
	function onGroupChange() {
		const ids = new Set(athleteOptions.map((a) => a.id));
		v.athleteIds = v.athleteIds.filter((id) => ids.has(id));
		if (!v.groupId) v.allAthletes = false;
		else if (!v.athleteIds.length) v.allAthletes = true;
	}

	function addRow() {
		const last = rows.at(-1);
		// nächste Übung aus der Bibliothek, die noch nicht im Plan ist
		const used = new Set(rows.map((r) => r.exerciseId));
		const exerciseId = library.find((e) => !used.has(e.id))?.id ?? library[0]?.id ?? '';
		const row: Row = {
			key: nextKey++,
			exerciseId,
			sets: last?.sets ?? 3,
			reps: last?.reps ?? '8',
			restSeconds: last?.restSeconds ?? 120,
			weightKg: null,
			restUnit: last?.restUnit ?? 'min'
		};
		applyDefaults(row, exerciseId);
		rows.push(row);
	}

	function move(i: number, dir: -1 | 1) {
		const j = i + dir;
		if (j < 0 || j >= rows.length) return;
		[rows[i], rows[j]] = [rows[j], rows[i]];
	}

	// Neue Übung anlegen
	let newExerciseFor = $state<number | null>(null);
	let newExerciseName = $state('');
	let newExerciseError = $state('');

	function onExerciseSelect(row: Row, value: string) {
		if (value === '__new') {
			newExerciseFor = row.key;
			newExerciseName = '';
			newExerciseError = '';
		} else {
			row.exerciseId = value;
			applyDefaults(row, value);
		}
	}

	async function saveNewExercise() {
		newExerciseError = '';
		const res = await fetch('/api/uebungen', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ name: newExerciseName })
		});
		const body: {
			id?: string;
			name?: string;
			standard?: boolean;
			message?: string;
		} = await res.json();
		if (!res.ok || !body.id) {
			newExerciseError = body.message ?? 'Konnte nicht gespeichert werden.';
			return;
		}
		if (!library.some((e) => e.id === body.id))
			library.push({ id: body.id, name: body.name!, standard: !!body.standard });
		const row = rows.find((r) => r.key === newExerciseFor);
		if (row) {
			row.exerciseId = body.id;
			applyDefaults(row, body.id);
		}
		newExerciseFor = null;
	}

	const exercisesJson = $derived(
		JSON.stringify(rows.map(({ key: _key, restUnit: _unit, ...r }) => (void _key, void _unit, r)))
	);
</script>

<form
	method="POST"
	class="flex flex-col gap-5"
	use:enhance={() => {
		saving = true;
		return async ({ update }) => {
			await update({ reset: false });
			saving = false;
		};
	}}
>
	<FormError message={error} />

	{#if mode === 'create'}
		<div>
			<label class="label" for="groupId">Für</label>
			<select
				class="input"
				id="groupId"
				name="groupId"
				bind:value={v.groupId}
				onchange={onGroupChange}
			>
				{#each groups as g (g.id)}<option value={g.id}>Gruppe „{g.name}“</option>{/each}
				<option value={null}>Einzeltraining (ohne Gruppe)</option>
			</select>
		</div>
	{:else if group}
		<p class="text-sm text-muted">Gruppe „{group.name}“</p>
	{/if}

	<!-- Kategorie -->
	<fieldset>
		<legend class="label">Kategorie</legend>
		<div class="grid grid-cols-3 gap-2">
			{#each CATEGORY_KEYS as key (key)}
				{@const c = CATEGORIES[key]}
				{@const Icon = c.icon}
				<label
					class="flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 text-sm font-semibold transition"
					style={v.category === key
						? `border-color: ${c.color}; background-color: color-mix(in srgb, ${c.color} 15%, transparent); color: ${c.color}`
						: 'border-color: var(--border)'}
				>
					<input
						class="sr-only"
						type="radio"
						name="category"
						value={key}
						bind:group={v.category}
						required
					/>
					<Icon class="size-6" />
					{c.label}
				</label>
			{/each}
		</div>
	</fieldset>

	<div>
		<label class="label" for="title">Titel <span class="font-normal">(optional)</span></label>
		<input
			class="input"
			id="title"
			name="title"
			maxlength="80"
			placeholder={v.category
				? `z. B. ${v.category === 'wand' ? 'Starttraining' : v.category === 'kraft' ? 'Oberkörper' : 'Intervalle'}`
				: ''}
			bind:value={v.title}
		/>
	</div>

	<div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
		<div class="col-span-2 sm:col-span-1">
			<label class="label" for="date">Datum</label>
			<input class="input" id="date" name="date" type="date" required bind:value={v.date} />
		</div>
		<div>
			<label class="label" for="startTime">Von</label>
			<input
				class="time input"
				id="startTime"
				name="startTime"
				type="time"
				bind:value={v.startTime}
			/>
		</div>
		<div>
			<label class="label" for="endTime">Bis</label>
			<input class="time input" id="endTime" name="endTime" type="time" bind:value={v.endTime} />
		</div>
	</div>

	<div>
		<label class="label" for="location">Ort</label>
		<input
			class="input"
			id="location"
			name="location"
			maxlength="100"
			placeholder="z. B. Kletterhalle Zürich"
			bind:value={v.location}
		/>
	</div>

	<!-- Athlet:innen -->
	<fieldset>
		<legend class="label">Athlet:innen</legend>
		{#if group}
			<label
				class="mb-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-surface-2 px-3"
			>
				<input
					type="checkbox"
					class="size-5 rounded border-border bg-surface text-accent focus:ring-accent"
					bind:checked={v.allAthletes}
				/>
				<span class="font-medium">Alle in der Gruppe</span>
			</label>
			<input type="hidden" name="allAthletes" value={v.allAthletes ? '1' : '0'} />
		{/if}
		{#if !v.allAthletes}
			{#if athleteOptions.length}
				<div class="flex flex-wrap gap-2">
					{#each athleteOptions as a (a.id)}
						<label
							class="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-medium transition has-checked:border-accent has-checked:bg-accent/15 has-checked:text-accent {v.athleteIds.includes(
								a.id
							)
								? ''
								: 'border-border'}"
						>
							<input
								type="checkbox"
								class="sr-only"
								name="athleteIds"
								value={a.id}
								bind:group={v.athleteIds}
							/>
							{a.label.split('#')[0]}<span class="text-muted">#{a.label.split('#')[1]}</span>
						</label>
					{/each}
				</div>
			{:else}
				<p class="text-sm text-muted">
					{group
						? 'In dieser Gruppe sind noch keine Athlet:innen.'
						: 'Du bist noch mit keinen Athlet:innen verbunden.'}
					<a href="/team" class="text-accent underline">Zum Team</a>
				</p>
			{/if}
		{/if}
	</fieldset>

	<!-- Kraft: Übungen -->
	{#if isKraft}
		<fieldset class="flex flex-col gap-2">
			<legend class="label">Übungen</legend>
			<input type="hidden" name="exercises" value={exercisesJson} />
			{#each rows as row, i (row.key)}
				<div class="rounded-xl border border-border bg-surface-2 p-3">
					<div class="mb-2 flex items-center gap-2">
						<div class="flex flex-col">
							<button
								type="button"
								class="text-muted disabled:opacity-30"
								onclick={() => move(i, -1)}
								disabled={i === 0}
								aria-label="Nach oben"
							>
								▲
							</button>
							<button
								type="button"
								class="text-muted disabled:opacity-30"
								onclick={() => move(i, 1)}
								disabled={i === rows.length - 1}
								aria-label="Nach unten"
							>
								▼
							</button>
						</div>
						<select
							class="input flex-1 bg-surface"
							aria-label="Übung"
							value={row.exerciseId}
							onchange={(e) => onExerciseSelect(row, e.currentTarget.value)}
						>
							{#each library as ex (ex.id)}<option value={ex.id}>{ex.name}</option>{/each}
							<option value="__new">+ Neue Übung …</option>
						</select>
						<button
							type="button"
							class="btn-ghost min-h-10 px-2"
							aria-label="Übung entfernen"
							onclick={() => rows.splice(i, 1)}
						>
							<Trash2 class="size-5" />
						</button>
					</div>
					{#if newExerciseFor === row.key}
						<div class="mb-2 flex flex-col gap-2 rounded-xl bg-surface p-2">
							<div class="flex gap-2">
								<input
									class="input flex-1"
									placeholder="Name der neuen Übung"
									aria-label="Name der neuen Übung"
									maxlength="40"
									bind:value={newExerciseName}
									onkeydown={(e) => {
										if (e.key === 'Enter') {
											e.preventDefault();
											void saveNewExercise();
										}
									}}
								/>
								<button type="button" class="btn-primary" onclick={saveNewExercise}>Anlegen</button>
								<button
									type="button"
									class="btn-ghost px-2"
									aria-label="Abbrechen"
									onclick={() => (newExerciseFor = null)}
								>
									<X class="size-5" />
								</button>
							</div>
							{#if newExerciseError}<p class="text-sm text-danger">{newExerciseError}</p>{/if}
							<p class="text-xs text-muted">Wird in deiner Übungsbibliothek gespeichert.</p>
						</div>
					{/if}
					<div class="grid grid-cols-3 gap-2">
						<label class="flex flex-col gap-1 text-xs text-muted">
							Sätze
							<input
								class="time input bg-surface px-2 text-center"
								type="number"
								inputmode="numeric"
								min="1"
								max="50"
								bind:value={row.sets}
							/>
						</label>
						<label class="flex flex-col gap-1 text-xs text-muted">
							Wdh.
							<input
								class="time input bg-surface px-2 text-center"
								inputmode="numeric"
								maxlength="12"
								placeholder="8–10"
								bind:value={row.reps}
							/>
						</label>
						<div class="flex flex-col gap-1 text-xs text-muted">
							<span class="flex items-center justify-between">
								Pause
								<span
									class="flex overflow-hidden rounded-md border border-border"
									role="radiogroup"
									aria-label="Einheit der Pause"
								>
									{#each ['s', 'min'] as u (u)}
										<button
											type="button"
											role="radio"
											aria-checked={(row.restUnit ?? 's') === u}
											class="min-h-7 px-2.5 text-xs font-semibold {(row.restUnit ?? 's') === u
												? 'bg-accent text-accent-contrast'
												: 'text-muted'}"
											onclick={() => (row.restUnit = u as 's' | 'min')}
										>
											{u}
										</button>
									{/each}
								</span>
							</span>
							<input
								class="time input bg-surface px-2 text-center"
								inputmode="decimal"
								aria-label="Pause in {row.restUnit === 'min' ? 'Minuten' : 'Sekunden'}"
								placeholder={row.restUnit === 'min' ? '2' : '90'}
								bind:value={
									() => restDisplay(row),
									(v: string) => (row.restSeconds = restFromInput(v, row.restUnit ?? 's'))
								}
							/>
						</div>
					</div>
					<div class="mt-2 flex items-center gap-2">
						<span class="w-16 text-xs text-muted">Gewicht</span>
						<button
							type="button"
							class="btn-secondary min-h-11 w-12 px-0 text-lg"
							aria-label="Gewicht minus {WEIGHT_STEP} kg"
							onclick={() => stepWeight(row, -1)}
						>
							−
						</button>
						<div class="relative flex-1">
							<input
								class="time input bg-surface pr-9 text-center"
								inputmode="decimal"
								aria-label="Gewicht in kg"
								placeholder="–"
								bind:value={
									() => (row.weightKg === null ? '' : String(row.weightKg).replace('.', ',')),
									(v: string) => (row.weightKg = parseKg(v))
								}
							/>
							<span
								class="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted"
							>
								kg
							</span>
						</div>
						<button
							type="button"
							class="btn-secondary min-h-11 w-12 px-0 text-lg"
							aria-label="Gewicht plus {WEIGHT_STEP} kg"
							onclick={() => stepWeight(row, 1)}
						>
							+
						</button>
					</div>
				</div>
			{/each}
			<button type="button" class="btn-secondary" onclick={addRow}>
				<Plus class="size-5" /> Übung hinzufügen
			</button>
		</fieldset>
	{/if}

	<div>
		<label class="label" for="plan">Trainingsplan</label>
		<textarea
			class="input min-h-40 py-3"
			id="plan"
			name="plan"
			maxlength="5000"
			placeholder="Was genau gemacht wird – z. B. Aufwärmen, Inhalte, Umfang …"
			bind:value={v.plan}></textarea>
	</div>

	{#if mode === 'create'}
		<fieldset class="flex flex-col gap-2">
			<legend class="label">Auch an weiteren Tagen anlegen</legend>
			{#each extraDates, i (i)}
				<div class="flex gap-2">
					<input class="input flex-1" type="date" name="extraDates" bind:value={extraDates[i]} />
					<button
						type="button"
						class="btn-ghost px-2"
						aria-label="Datum entfernen"
						onclick={() => extraDates.splice(i, 1)}
					>
						<X class="size-5" />
					</button>
				</div>
			{/each}
			<button
				type="button"
				class="btn-secondary"
				onclick={() => {
					const last = extraDates.at(-1) || v.date;
					extraDates.push(isISODate(last) ? addDays(last, 7) : '');
				}}
			>
				<CalendarPlus class="size-5" /> Weiteres Datum
			</button>
		</fieldset>
	{/if}

	<div
		class="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 grid grid-cols-2 gap-2 border-t border-border bg-bg/95 px-4 py-3 pb-safe backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:px-0"
	>
		<a href={cancelHref} class="btn-secondary">Abbrechen</a>
		<button class="btn-primary" disabled={saving || !v.category}>
			{saving ? 'Speichert …' : mode === 'create' ? 'Anlegen' : 'Speichern'}
		</button>
	</div>
</form>
