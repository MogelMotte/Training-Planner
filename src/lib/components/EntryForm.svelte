<script lang="ts">
	import { enhance } from '$app/forms';
	import { ABSENCE_KINDS, ENTRY_TYPES, type AbsenceKind, type EntryType } from '#lib/categories.ts';
	import type { EntryValues } from '#lib/training.ts';
	import AudiencePicker from './AudiencePicker.svelte';
	import FormError from './FormError.svelte';

	interface Option {
		id: string;
		label: string;
	}

	let {
		type,
		mode,
		role,
		values,
		groups = [],
		connected = [],
		error,
		cancelHref
	}: {
		type: EntryType;
		mode: 'create' | 'edit';
		role: 'coach' | 'athlete';
		values: EntryValues;
		groups?: { id: string; name: string; athletes: Option[] }[];
		connected?: Option[];
		error?: string | null;
		cancelHref: string;
	} = $props();

	// svelte-ignore state_referenced_locally
	let v = $state(structuredClone($state.snapshot(values)));
	let saving = $state(false);
	// svelte-ignore state_referenced_locally
	let multiDay = $state(values.endDate !== '' && values.endDate !== values.date);

	const t = $derived(ENTRY_TYPES[type]);
	const isAbsence = $derived(type === 'absence');
	const isCamp = $derived(type === 'camp');
	const showTimes = $derived(!isAbsence && !isCamp && !multiDay);
	const rangeAlways = $derived(isAbsence || isCamp);

	const placeholders: Record<EntryType, string> = {
		appointment: 'z. B. Arzttermin, Teambesprechung',
		physio: 'z. B. Physiotherapie, Massage, Tape',
		exam: 'z. B. Mathe-Klausur',
		competition: 'z. B. Swiss Cup Villars',
		camp: 'z. B. Trainingslager Arco',
		absence: ''
	};

	function onDateChange() {
		if (!v.endDate || v.endDate < v.date) v.endDate = v.date;
	}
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

	{#if isAbsence}
		<fieldset>
			<legend class="label">Ich bin …</legend>
			<div class="grid grid-cols-2 gap-2">
				{#each Object.entries(ABSENCE_KINDS) as [key, k] (key)}
					{@const Icon = k.icon}
					<label
						class="flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 font-semibold transition"
						style={v.absenceKind === key
							? `border-color: ${t.color}; background-color: color-mix(in srgb, ${t.color} 15%, transparent); color: ${t.color}`
							: 'border-color: var(--border)'}
					>
						<input
							class="sr-only"
							type="radio"
							name="absenceKind"
							value={key as AbsenceKind}
							bind:group={v.absenceKind}
							required
						/>
						<Icon class="size-6" />
						{k.label}
					</label>
				{/each}
			</div>
		</fieldset>
	{/if}

	<div>
		<label class="label" for="title">
			{isAbsence ? 'Kurzbeschreibung' : 'Titel'}
			{#if isAbsence}<span class="font-normal">(optional)</span>{/if}
		</label>
		<input
			class="input"
			id="title"
			name="title"
			maxlength="80"
			required={!isAbsence}
			placeholder={isAbsence ? 'z. B. Fingerverletzung, Grippe' : placeholders[type]}
			bind:value={v.title}
		/>
	</div>

	<div class="grid grid-cols-2 gap-3">
		<div>
			<label class="label" for="date">{rangeAlways || multiDay ? 'Von' : 'Datum'}</label>
			<input
				class="input"
				id="date"
				name="date"
				type="date"
				required
				bind:value={v.date}
				onchange={onDateChange}
			/>
		</div>
		{#if rangeAlways || multiDay}
			<div>
				<label class="label" for="endDate">Bis</label>
				<input
					class="input"
					id="endDate"
					name="endDate"
					type="date"
					min={v.date}
					required
					bind:value={v.endDate}
				/>
			</div>
		{:else}
			<input type="hidden" name="endDate" value={v.date} />
			<label class="flex items-end pb-2">
				<span class="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-muted">
					<input
						type="checkbox"
						class="size-5 rounded border-border bg-surface-2 text-accent focus:ring-accent"
						bind:checked={multiDay}
						onchange={() => {
							if (multiDay && v.endDate <= v.date) v.endDate = v.date;
						}}
					/>
					Mehrtägig
				</span>
			</label>
		{/if}
	</div>

	{#if showTimes}
		<div class="grid grid-cols-2 gap-3">
			<div>
				<label class="label" for="startTime">
					Uhrzeit von <span class="font-normal">(optional)</span>
				</label>
				<input
					class="time input"
					id="startTime"
					name="startTime"
					type="time"
					bind:value={v.startTime}
				/>
			</div>
			<div>
				<label class="label" for="endTime">bis</label>
				<input class="time input" id="endTime" name="endTime" type="time" bind:value={v.endTime} />
			</div>
		</div>
	{/if}

	{#if !isAbsence}
		<div>
			<label class="label" for="location">Ort <span class="font-normal">(optional)</span></label>
			<input class="input" id="location" name="location" maxlength="100" bind:value={v.location} />
		</div>
	{/if}

	{#if role === 'coach'}
		<AudiencePicker
			{groups}
			{connected}
			canChangeGroup={mode === 'create'}
			noGroupLabel="Ohne Gruppe (einzelne Athlet:innen oder nur ich)"
			noGroupHint="Wählst du niemanden aus, siehst nur du den Eintrag."
			bind:groupId={v.groupId}
			bind:allAthletes={v.allAthletes}
			bind:athleteIds={v.athleteIds}
		/>
	{:else}
		<label class="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-surface-2 px-3 py-3">
			<input
				type="checkbox"
				class="mt-0.5 size-5 rounded border-border bg-surface text-accent focus:ring-accent"
				bind:checked={v.isPrivate}
			/>
			<span>
				<span class="font-medium">Nur für mich und meine Coaches</span>
				<span class="block text-xs text-muted">
					Sonst sehen es alle in deinen Trainingsgruppen.
				</span>
			</span>
		</label>
		<input type="hidden" name="isPrivate" value={v.isPrivate ? '1' : '0'} />
	{/if}

	<div>
		<label class="label" for="note">Notiz <span class="font-normal">(optional)</span></label>
		<textarea
			class="input min-h-28 py-3"
			id="note"
			name="note"
			maxlength="2000"
			placeholder={isAbsence ? 'z. B. was passiert ist, was trainiert werden kann …' : ''}
			bind:value={v.note}></textarea>
	</div>

	{#if isAbsence && mode === 'create'}
		<p class="text-sm text-muted">Deine Coaches werden in der App benachrichtigt.</p>
	{/if}

	<div
		class="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 grid grid-cols-2 gap-2 border-t border-border bg-bg/95 px-4 py-3 pb-safe backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:px-0"
	>
		<a href={cancelHref} class="btn-secondary">Abbrechen</a>
		<button class="btn-primary" disabled={saving}>
			{saving
				? 'Speichert …'
				: mode === 'create'
					? isAbsence
						? 'Melden'
						: 'Anlegen'
					: 'Speichern'}
		</button>
	</div>
</form>
