<script lang="ts">
	import { enhance } from '$app/forms';
	import { Plus, Trash2, TrendingUp, X } from '@lucide/svelte';
	import { labelShortDate, todayISO } from '#lib/dates.ts';
	import { formatKg } from '#lib/notes.ts';
	import FormError from './FormError.svelte';
	import StrengthChart from './StrengthChart.svelte';

	interface Value {
		id: string;
		author_id: string;
		kind: '1rm' | 'workset';
		weight_kg: number;
		reps: number | null;
		date: string;
	}

	let {
		exercise,
		values,
		canWrite,
		me,
		form
	}: {
		exercise: string;
		values: Value[];
		canWrite: boolean;
		me: string;
		form:
			{ action?: string; message?: string; exercise?: string; kind?: string } | null | undefined;
	} = $props();

	const oneRm = $derived(values.filter((v) => v.kind === '1rm'));
	const worksets = $derived(values.filter((v) => v.kind === 'workset'));
	const current = $derived(oneRm[0] ?? null);
	const best = $derived(
		oneRm.reduce<Value | null>((b, v) => (!b || v.weight_kg > b.weight_kg ? v : b), null)
	);
	const label = (v: Value) =>
		v.kind === '1rm' ? formatKg(v.weight_kg) : `${formatKg(v.weight_kg)} × ${v.reps} Wdh.`;
	const err = (kind: string) =>
		form?.action === 'addValue' && form.exercise === exercise && form.kind === kind
			? form.message
			: null;

	let showAll = $state(false);
	let adding = $state(false);
</script>

<div class="flex flex-col gap-3 rounded-xl bg-surface-2 p-3">
	<div class="flex flex-wrap items-baseline justify-between gap-2">
		<div>
			<p class="text-xs text-muted">One Rep Max (aktuell)</p>
			<p class="time text-2xl font-extrabold text-accent">
				{current ? formatKg(current.weight_kg) : '–'}
			</p>
		</div>
		{#if current}
			<p class="text-right text-xs text-muted">
				vom {labelShortDate(current.date)}{best && best.id !== current.id
					? ` · Bestwert ${formatKg(best.weight_kg)}`
					: ''}
			</p>
		{/if}
	</div>

	{#if values.length > 1}
		<StrengthChart
			oneRm={oneRm.map((v) => ({ date: v.date, kg: v.weight_kg, label: label(v) }))}
			worksets={worksets.map((v) => ({ date: v.date, kg: v.weight_kg, label: label(v) }))}
		/>
	{/if}

	{#if canWrite && !adding}
		<button type="button" class="btn-secondary min-h-10 text-sm" onclick={() => (adding = true)}>
			<Plus class="size-4" /> 1RM oder Arbeitssatz eintragen
		</button>
	{/if}
	{#if canWrite && adding}
		<div class="grid gap-2 sm:grid-cols-2">
			<form method="POST" action="?bereich=kraft&/addValue" class="flex flex-col gap-1" use:enhance>
				<input type="hidden" name="exercise" value={exercise} />
				<input type="hidden" name="kind" value="1rm" />
				<span class="text-xs font-medium text-muted">Neuer 1RM</span>
				<div class="flex flex-wrap items-center gap-2">
					<input
						class="time input w-20 bg-surface px-2 text-center"
						name="weight"
						inputmode="decimal"
						placeholder="kg"
						aria-label="1RM in kg"
						required
					/>
					<input
						class="input w-auto min-w-36 flex-1 bg-surface px-2"
						type="date"
						name="date"
						defaultValue={todayISO()}
						max={todayISO()}
						aria-label="Datum"
					/>
					<button class="btn-primary px-4" aria-label="Hinzufügen">+</button>
				</div>
				<FormError message={err('1rm')} />
			</form>
			<form method="POST" action="?bereich=kraft&/addValue" class="flex flex-col gap-1" use:enhance>
				<input type="hidden" name="exercise" value={exercise} />
				<input type="hidden" name="kind" value="workset" />
				<span class="text-xs font-medium text-muted">Neuer Arbeitssatz</span>
				<div class="flex flex-wrap items-center gap-2">
					<input
						class="time input w-20 bg-surface px-2 text-center"
						name="weight"
						inputmode="decimal"
						placeholder="kg"
						aria-label="Gewicht in kg"
						required
					/>
					<span class="text-muted">×</span>
					<input
						class="time input w-16 bg-surface px-2 text-center"
						name="reps"
						inputmode="numeric"
						placeholder="Wdh."
						aria-label="Wiederholungen"
						required
					/>
					<input
						class="input w-auto min-w-36 flex-1 bg-surface px-2"
						type="date"
						name="date"
						defaultValue={todayISO()}
						max={todayISO()}
						aria-label="Datum"
					/>
					<button class="btn-primary px-4" aria-label="Hinzufügen">+</button>
				</div>
				<FormError message={err('workset')} />
			</form>
			<button
				type="button"
				class="btn-ghost min-h-9 text-sm sm:col-span-2"
				onclick={() => (adding = false)}
			>
				<X class="size-4" /> Fertig
			</button>
		</div>
	{/if}

	{#if values.length}
		<ul class="flex flex-col divide-y divide-border text-sm">
			{#each showAll ? values : values.slice(0, 5) as v (v.id)}
				<li class="flex items-center gap-2 py-1.5">
					<span class="w-20 text-xs text-muted">{labelShortDate(v.date)}</span>
					<span class="w-24 text-xs text-muted">{v.kind === '1rm' ? '1RM' : 'Arbeitssatz'}</span>
					<span class="time flex-1 font-semibold">{label(v)}</span>
					{#if canWrite && v.author_id === me}
						<form
							method="POST"
							action="?bereich=kraft&/deleteValue"
							use:enhance
							onsubmit={(e) => {
								if (!confirm('Diesen Eintrag löschen?')) e.preventDefault();
							}}
						>
							<input type="hidden" name="id" value={v.id} />
							<button class="btn-ghost min-h-8 px-2 hover:text-danger" aria-label="Eintrag löschen">
								<Trash2 class="size-4" />
							</button>
						</form>
					{/if}
				</li>
			{/each}
		</ul>
		{#if values.length > 5}
			<button
				type="button"
				class="self-start text-sm text-muted underline"
				onclick={() => (showAll = !showAll)}
			>
				{showAll ? 'Weniger anzeigen' : `Alle ${values.length} Einträge`}
			</button>
		{/if}
	{:else}
		<p class="flex items-center gap-2 text-sm text-muted">
			<TrendingUp class="size-4" /> Noch keine Werte.
		</p>
	{/if}
</div>
