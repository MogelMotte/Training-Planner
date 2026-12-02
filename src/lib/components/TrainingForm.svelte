<script lang="ts">
	import AudiencePicker from './AudiencePicker.svelte';
	import { enhance } from '$app/forms';
	import { CalendarPlus, Plus, Trash2, User, X } from '@lucide/svelte';
	import { CATEGORIES, CATEGORY_KEYS } from '#lib/categories.ts';
	import { addDays, isISODate } from '#lib/dates.ts';
	import type { ExerciseRow, TrainingValues } from '#lib/training.ts';
	import { wallPlanText, type WallItem } from '#lib/wall-plan.ts';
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
		cancelHref,
		selfOnly = false,
		presets = [],
		wallPresets = []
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
		/** Athlet:in plant für sich selbst – keine Auswahl „Für wen?“ */
		selfOnly?: boolean;
		/** eigene Kraft-Vorlagen (z. B. „Kraft 1“) */
		presets?: { id: string; name: string; exercises: ExerciseRow[] }[];
		/** eigene Wand-Vorlagen (Läufe, Starts, Parts) */
		wallPresets?: { id: string; name: string; items: WallItem[] }[];
	} = $props();

	/** Wand-Vorlage übernehmen: Bausteine als Text in den Trainingsplan */
	let wallPresetId = $state<string | null>(null);
	function applyWallPreset(p: { id: string; name: string; items: WallItem[] }) {
		const text = wallPlanText(p.items);
		if (
			v.plan.trim() &&
			v.plan.trim() !== text &&
			!confirm(`Trainingsplan durch „${p.name}“ ersetzen?`)
		)
			return;
		v.plan = text;
		if (!v.title.trim()) v.title = p.name;
		wallPresetId = p.id;
	}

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

	const isKraft = $derived(v.category === 'kraft');

	// --- Kraft-Vorlagen (selbst angelegt) ---------------------------------------------
	// svelte-ignore state_referenced_locally
	let myPresets = $state([...presets]);
	let presetId = $state<string | null>(null);
	let presetName = $state('');
	let presetMsg = $state<{ ok: boolean; text: string } | null>(null);
	let presetBusy = $state(false);
	let managePresets = $state(false);
	const activePreset = $derived(myPresets.find((p) => p.id === presetId) ?? null);

	/** Vorlage übernehmen: Übungen, Sätze, Wiederholungen, Pausen und Gewichte */
	function applyPreset(p: (typeof myPresets)[number]) {
		if (
			rows.length &&
			presetId !== p.id &&
			!confirm(`Übungen durch die Vorlage „${p.name}“ ersetzen?`)
		)
			return;
		const known = new Set(library.map((e) => e.id));
		rows = p.exercises
			.filter((e) => known.has(e.exerciseId))
			.map((e) => ({ ...e, key: nextKey++, restUnit: unitFor(e.restSeconds) }));
		if (!v.title.trim()) v.title = p.name;
		presetId = p.id;
		presetName = p.name;
		presetMsg = null;
	}

	async function savePreset(asNew: boolean) {
		presetMsg = null;
		const name = presetName.trim() || v.title.trim();
		if (!name) {
			presetMsg = { ok: false, text: 'Bitte gib der Vorlage einen Namen, z. B. „Kraft 1“.' };
			return;
		}
		presetBusy = true;
		try {
			const res = await fetch('/api/kraft-vorlagen', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({
					id: asNew ? null : presetId,
					name,
					exercises: JSON.parse(exercisesJson) as unknown
				})
			});
			const body: { id?: string; name?: string; exercises?: ExerciseRow[]; message?: string } =
				await res.json();
			if (!res.ok || !body.id) {
				presetMsg = { ok: false, text: body.message ?? 'Konnte nicht gespeichert werden.' };
				return;
			}
			const saved = { id: body.id, name: body.name!, exercises: body.exercises ?? [] };
			myPresets = [...myPresets.filter((p) => p.id !== saved.id), saved].sort((a, b) =>
				a.name.localeCompare(b.name, 'de')
			);
			presetId = saved.id;
			presetName = saved.name;
			presetMsg = {
				ok: true,
				text: asNew
					? `Vorlage „${saved.name}“ gespeichert.`
					: `Vorlage „${saved.name}“ aktualisiert.`
			};
		} catch {
			presetMsg = { ok: false, text: 'Keine Verbindung – bitte nochmal versuchen.' };
		} finally {
			presetBusy = false;
		}
	}

	async function removePreset(p: (typeof myPresets)[number]) {
		if (!confirm(`Vorlage „${p.name}“ löschen?`)) return;
		const res = await fetch(`/api/kraft-vorlagen/${p.id}`, { method: 'DELETE' }).catch(() => null);
		if (!res?.ok) {
			presetMsg = { ok: false, text: 'Konnte nicht gelöscht werden.' };
			return;
		}
		myPresets = myPresets.filter((x) => x.id !== p.id);
		if (presetId === p.id) presetId = null;
		if (!myPresets.length) managePresets = false;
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

	{#if selfOnly}
		<p class="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
			<User class="size-4 text-accent" />
			<span><strong>Nur für dich</strong> · deine Coaches sehen es auch</span>
		</p>
	{:else}
		<AudiencePicker
			{groups}
			{connected}
			canChangeGroup={mode === 'create'}
			noGroupLabel="Einzeltraining (ohne Gruppe)"
			bind:groupId={v.groupId}
			bind:allAthletes={v.allAthletes}
			bind:athleteIds={v.athleteIds}
		/>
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

	<!-- Kraft: Übungen -->
	{#if isKraft}
		<fieldset class="flex min-w-0 flex-col gap-2">
			<legend class="label">Übungen</legend>
			<input type="hidden" name="exercises" value={exercisesJson} />

			<!-- Vorlagen: antippen = Übungen übernehmen -->
			<div class="flex flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3">
				<div class="flex items-center justify-between gap-2">
					<span class="text-sm font-semibold">Vorlagen</span>
					{#if myPresets.length}
						<button
							type="button"
							class="text-xs font-semibold text-muted hover:text-text"
							onclick={() => (managePresets = !managePresets)}
						>
							{managePresets ? 'Fertig' : 'Bearbeiten'}
						</button>
					{/if}
				</div>
				{#if myPresets.length}
					<div class="flex flex-wrap gap-2">
						{#each myPresets as p (p.id)}
							<span
								class="flex items-center rounded-full border text-sm font-semibold transition {presetId ===
								p.id
									? 'border-accent bg-accent/15 text-accent'
									: 'border-border bg-surface text-text'}"
							>
								<button
									type="button"
									class="px-3 py-1.5"
									onclick={() => applyPreset(p)}
									title="{p.exercises.length} Übungen übernehmen"
								>
									{p.name}
								</button>
								{#if managePresets}
									<button
										type="button"
										class="-ml-1 grid size-7 place-items-center rounded-full text-danger hover:bg-danger/10"
										aria-label="Vorlage {p.name} löschen"
										onclick={() => removePreset(p)}
									>
										<X class="size-4" />
									</button>
								{/if}
							</span>
						{/each}
					</div>
				{:else}
					<p class="text-xs text-muted">
						Noch keine Vorlagen. Stell unten Übungen zusammen und speichere sie als Vorlage – z. B.
						„Kraft 1“. Beim nächsten Mal reicht ein Tipp.
					</p>
				{/if}

				{#if rows.length}
					<div class="flex flex-col gap-2 border-t border-border pt-2">
						<input
							class="input min-h-10 w-full py-1 text-sm"
							placeholder="Name der Vorlage, z. B. Kraft 1"
							maxlength="40"
							bind:value={presetName}
						/>
						<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
							{#if activePreset}
								<button
									type="button"
									class="btn-secondary min-h-10 min-w-0 px-3 text-sm"
									disabled={presetBusy}
									onclick={() => savePreset(false)}
								>
									„{activePreset.name}“ aktualisieren
								</button>
							{/if}
							<button
								type="button"
								class="btn-secondary min-h-10 min-w-0 px-3 text-sm"
								disabled={presetBusy}
								onclick={() => savePreset(true)}
							>
								Als neue Vorlage speichern
							</button>
						</div>
					</div>
				{/if}
				{#if presetMsg}
					<p class="text-xs {presetMsg.ok ? 'text-success' : 'text-danger'}">{presetMsg.text}</p>
				{/if}
			</div>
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

	<!-- Wand: Vorlagen aus der Trainingsplanung -->
	{#if v.category === 'wand'}
		<div class="flex flex-col gap-2 rounded-xl border border-border bg-surface-2 p-3">
			<div class="flex items-center justify-between gap-2">
				<span class="text-sm font-semibold">Wand-Vorlagen</span>
				<a href="/planung?art=wand" class="text-xs font-semibold text-muted hover:text-text">
					Verwalten
				</a>
			</div>
			{#if wallPresets.length}
				<div class="flex flex-wrap gap-2">
					{#each wallPresets as p (p.id)}
						<button
							type="button"
							class="rounded-full border px-3 py-1.5 text-sm font-semibold transition {wallPresetId ===
							p.id
								? 'border-accent bg-accent/15 text-accent'
								: 'border-border bg-surface text-text'}"
							onclick={() => applyWallPreset(p)}
						>
							{p.name}
						</button>
					{/each}
				</div>
			{:else}
				<p class="text-xs text-muted">
					Noch keine Wand-Vorlagen. Unter <a href="/planung?art=wand" class="underline">Planung</a>
					stellst du Pläne aus Läufen, Starts und Parts zusammen.
				</p>
			{/if}
		</div>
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
