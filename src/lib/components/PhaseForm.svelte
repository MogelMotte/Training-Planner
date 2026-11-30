<script lang="ts">
	import { enhance } from '$app/forms';
	import { PHASES, PHASE_KEYS } from '#lib/categories.ts';
	import type { PhaseValues } from '#lib/training.ts';
	import AudiencePicker from './AudiencePicker.svelte';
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
		error,
		cancelHref
	}: {
		mode: 'create' | 'edit';
		values: PhaseValues;
		groups: { id: string; name: string; athletes: Option[] }[];
		connected: Option[];
		error?: string | null;
		cancelHref: string;
	} = $props();

	// svelte-ignore state_referenced_locally
	let v = $state(structuredClone($state.snapshot(values)));
	let saving = $state(false);
</script>

<form
	method="POST"
	action="?/save"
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

	<fieldset>
		<legend class="label">Phase</legend>
		<div class="grid grid-cols-2 gap-2 sm:grid-cols-3">
			{#each PHASE_KEYS as key (key)}
				{@const p = PHASES[key]}
				<label
					class="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border-2 px-3 text-sm font-semibold transition"
					style={v.type === key
						? `border-color: ${p.color}; background-color: color-mix(in srgb, ${p.color} 18%, transparent)`
						: 'border-color: var(--border)'}
				>
					<input
						class="sr-only"
						type="radio"
						name="type"
						value={key}
						bind:group={v.type}
						required
					/>
					<span class="size-3 shrink-0 rounded-full" style="background-color: {p.color}"></span>
					{p.label}
				</label>
			{/each}
		</div>
	</fieldset>

	<div class="grid grid-cols-2 gap-3">
		<div>
			<label class="label" for="startDate">Von</label>
			<input
				class="input"
				id="startDate"
				name="startDate"
				type="date"
				required
				bind:value={v.startDate}
				onchange={() => {
					if (v.endDate < v.startDate) v.endDate = v.startDate;
				}}
			/>
		</div>
		<div>
			<label class="label" for="endDate">Bis</label>
			<input
				class="input"
				id="endDate"
				name="endDate"
				type="date"
				min={v.startDate}
				required
				bind:value={v.endDate}
			/>
		</div>
	</div>

	<AudiencePicker
		{groups}
		{connected}
		canChangeGroup={mode === 'create'}
		noGroupLabel="Einzelne Athlet:innen (ohne Gruppe)"
		bind:groupId={v.groupId}
		bind:allAthletes={v.allAthletes}
		bind:athleteIds={v.athleteIds}
	/>

	<div>
		<label class="label" for="note">Notiz <span class="font-normal">(optional)</span></label>
		<textarea
			class="input min-h-24 py-3"
			id="note"
			name="note"
			maxlength="500"
			placeholder="z. B. Ziele dieser Phase"
			bind:value={v.note}></textarea>
	</div>

	<div
		class="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] -mx-4 grid grid-cols-2 gap-2 border-t border-border bg-bg/95 px-4 py-3 pb-safe backdrop-blur md:static md:mx-0 md:border-0 md:bg-transparent md:px-0"
	>
		<a href={cancelHref} class="btn-secondary">Abbrechen</a>
		<button class="btn-primary" disabled={saving || !v.type}>
			{saving ? 'Speichert …' : mode === 'create' ? 'Festlegen' : 'Speichern'}
		</button>
	</div>
</form>
