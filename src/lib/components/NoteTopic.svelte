<script lang="ts">
	import { enhance } from '$app/forms';
	import { ChevronDown, Pencil, Plus, Trash2 } from '@lucide/svelte';
	import { labelShortDate, todayISO } from '#lib/dates.ts';
	import FormError from './FormError.svelte';

	interface Note {
		id: string;
		athlete_id: string;
		author_id: string;
		author_name: string;
		date: string;
		text: string;
	}

	let {
		area,
		topic,
		spot = null,
		label,
		notes,
		canWrite,
		me,
		isAthlete = false,
		compact = false,
		form
	}: {
		area: 'wand' | 'kraft';
		topic: string;
		/** Stelle an der Wand (optional) */
		spot?: string | null;
		label: string;
		notes: Note[];
		canWrite: boolean;
		me: string;
		isAthlete?: boolean;
		/** Schmale Darstellung (z. B. neben der Wandkarte) */
		compact?: boolean;
		form: { action?: string; message?: string; topic?: string; id?: string } | null | undefined;
	} = $props();

	let adding = $state(false);
	let showHistory = $state(false);
	let editing = $state<string | null>(null);

	const latest = $derived(notes[0] ?? null);
	const older = $derived(notes.slice(1));
	const key = $derived(`${area}:${topic}${spot ? `@${spot}` : ''}`);
	const addError = $derived(form?.action === 'addNote' && form.topic === key ? form.message : null);

	const confirmDelete = (e: SubmitEvent) => {
		if (!confirm('Diese Notiz löschen?')) e.preventDefault();
	};
</script>

{#snippet noteBody(n: Note, prominent: boolean)}
	{#if editing === n.id}
		<form
			method="POST"
			action="?bereich={area}&/updateNote"
			class="flex flex-col gap-2"
			use:enhance={() =>
				async ({ result, update }) => {
					await update({ reset: false });
					if (result.type === 'success') editing = null;
				}}
		>
			<input type="hidden" name="id" value={n.id} />
			<input
				class="input"
				type="date"
				name="date"
				value={n.date}
				max={todayISO()}
				aria-label="Datum"
				required
			/>
			<textarea class="input min-h-24 py-2" name="text" maxlength="2000" required>{n.text}</textarea
			>
			{#if form?.action === 'updateNote' && form.id === n.id}<FormError
					message={form.message}
				/>{/if}
			<div class="grid grid-cols-2 gap-2">
				<button type="button" class="btn-secondary" onclick={() => (editing = null)}>
					Abbrechen
				</button>
				<button class="btn-primary">Speichern</button>
			</div>
		</form>
	{:else}
		<p class="leading-relaxed whitespace-pre-wrap {prominent ? '' : 'text-sm'}">{n.text}</p>
		<div class="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
			<span class="flex items-center gap-1.5">
				{labelShortDate(n.date)} · {n.author_id === me ? 'Du' : n.author_name}
				{#if n.author_id === n.athlete_id}
					<span class="rounded-full bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-text">
						Athlet:in
					</span>
				{/if}
			</span>
			{#if canWrite && n.author_id === me}
				<span class="flex gap-1">
					<button
						type="button"
						class="btn-ghost min-h-8 px-2"
						aria-label="Notiz bearbeiten"
						onclick={() => (editing = n.id)}
					>
						<Pencil class="size-4" />
					</button>
					<form
						method="POST"
						action="?bereich={area}&/deleteNote"
						use:enhance
						onsubmit={confirmDelete}
					>
						<input type="hidden" name="id" value={n.id} />
						<button class="btn-ghost min-h-8 px-2 hover:text-danger" aria-label="Notiz löschen">
							<Trash2 class="size-4" />
						</button>
					</form>
				</span>
			{/if}
		</div>
	{/if}
{/snippet}

<section class="flex flex-col card {compact ? 'gap-2 p-3 text-sm' : 'gap-3 p-4'}">
	<div class="flex items-center justify-between gap-2">
		<h3 class="font-bold">{label}</h3>
		{#if canWrite && !adding}
			<button
				type="button"
				class="btn-ghost min-h-9 px-2 text-sm text-accent"
				onclick={() => (adding = true)}
			>
				<Plus class="size-4" /> Notiz
			</button>
		{/if}
	</div>

	{#if adding}
		<form
			method="POST"
			action="?bereich={area}&/addNote"
			class="flex flex-col gap-2 rounded-xl bg-surface-2 p-3"
			use:enhance={() =>
				async ({ result, update }) => {
					await update();
					if (result.type === 'success') adding = false;
				}}
		>
			<input type="hidden" name="area" value={area} />
			<input type="hidden" name="topic" value={topic} />
			<input type="hidden" name="spot" value={spot ?? ''} />
			<textarea
				class="input min-h-24 bg-surface py-2"
				name="text"
				maxlength="2000"
				placeholder={isAthlete
					? `Wie hat sich ${label} angefühlt? Was hast du gemerkt?`
					: `Feedback zu ${label} …`}
				required></textarea>
			<label class="flex items-center gap-2 text-sm text-muted">
				Datum
				<input
					class="input w-auto flex-1 bg-surface"
					type="date"
					name="date"
					defaultValue={todayISO()}
					max={todayISO()}
					required
				/>
			</label>
			<div class="grid grid-cols-2 gap-2">
				<button type="button" class="btn-secondary" onclick={() => (adding = false)}>
					Abbrechen
				</button>
				<button class="btn-primary">Speichern</button>
			</div>
			<FormError message={addError} />
		</form>
	{/if}

	{#if latest}
		<div
			class="border-l-2 pl-3 {latest.author_id === latest.athlete_id
				? 'border-muted'
				: 'border-accent'}"
		>
			{@render noteBody(latest, true)}
		</div>
		{#if older.length}
			<button
				type="button"
				class="flex items-center gap-1 self-start text-sm text-muted"
				onclick={() => (showHistory = !showHistory)}
				aria-expanded={showHistory}
			>
				<ChevronDown class="size-4 transition {showHistory ? 'rotate-180' : ''}" />
				Verlauf ({older.length} ältere)
			</button>
			{#if showHistory}
				<ul class="flex flex-col gap-3 border-l-2 border-border pl-3">
					{#each older as n (n.id)}<li>{@render noteBody(n, false)}</li>{/each}
				</ul>
			{/if}
		{/if}
	{:else if !adding}
		<p class="text-sm text-muted">Noch keine Notiz.</p>
	{/if}
</section>
