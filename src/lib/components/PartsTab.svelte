<script lang="ts">
	/**
	 * Parts: einzelne Wandabschnitte (Start, Mitte, Oben) statt ganzer Läufe.
	 * Schnelleingabe oben, darunter pro Athlet:in die Parts mit Bestzeit pro Bereich.
	 * Parts zählen nicht für Runs, PB oder Tagesbestzeit.
	 */
	import { enhance } from '$app/forms';
	import { tick } from 'svelte';
	import { Video } from '@lucide/svelte';
	import FormError from './FormError.svelte';
	import { SECTION_KEYS, SECTIONS, type Section } from '#lib/parts.ts';
	import { formatMs } from '#lib/runs.ts';

	interface Part {
		id: string;
		athlete_id: string;
		athlete_name: string;
		athlete_tag: string;
		number: number;
		section: Section;
		time_ms: number | null;
		note: string | null;
	}

	let {
		parts,
		writable,
		form,
		videoByPart = {}
	}: {
		parts: Part[];
		writable: { id: string; name: string; tag: string }[];
		form: { action?: string; message?: string; partId?: string } | null | undefined;
		videoByPart?: Record<string, string>;
	} = $props();

	// --- Schnelleingabe ---------------------------------------------------------
	// svelte-ignore state_referenced_locally
	let athleteId = $state(writable[0]?.id ?? '');
	// Bereich bleibt nach dem Speichern gleich – meist macht man mehrere Starts hintereinander
	let section = $state<Section>('start');
	let time = $state('');
	let note = $state('');
	let saving = $state(false);
	let timeInput = $state<HTMLInputElement | null>(null);

	const canWrite = $derived(new Set(writable.map((w) => w.id)));
	const nextNumber = $derived(parts.filter((p) => p.athlete_id === athleteId).length + 1);

	// --- Liste nach Athlet:in -------------------------------------------------------
	const byAthlete = $derived.by(() => {
		const groups: {
			id: string;
			label: string;
			parts: Part[];
			best: Partial<Record<Section, number>>;
		}[] = [];
		for (const p of parts) {
			let g = groups.find((x) => x.id === p.athlete_id);
			if (!g) {
				g = { id: p.athlete_id, label: `${p.athlete_name}#${p.athlete_tag}`, parts: [], best: {} };
				groups.push(g);
			}
			g.parts.push(p);
			if (p.time_ms !== null && (g.best[p.section] ?? Infinity) > p.time_ms)
				g.best[p.section] = p.time_ms;
		}
		return groups;
	});

	// --- Bearbeiten -----------------------------------------------------------------
	let editing = $state<string | null>(null);
	let edit = $state<{ section: Section; time: string; note: string }>({
		section: 'start',
		time: '',
		note: ''
	});

	function startEdit(p: Part) {
		if (!canWrite.has(p.athlete_id)) return;
		if (editing === p.id) {
			editing = null;
			return;
		}
		editing = p.id;
		edit = {
			section: p.section,
			time: p.time_ms !== null ? formatMs(p.time_ms) : '',
			note: p.note ?? ''
		};
	}
</script>

{#snippet sectionPicker(value: Section, set: (s: Section) => void, small = false)}
	<div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Bereich">
		{#each SECTION_KEYS as key (key)}
			{@const s = SECTIONS[key]}
			<button
				type="button"
				role="radio"
				aria-checked={value === key}
				class="flex flex-col items-center justify-center rounded-xl border-2 font-bold transition {small
					? 'min-h-10 text-sm'
					: 'min-h-14'} {value === key
					? 'text-white'
					: 'border-transparent bg-surface-2 text-muted'}"
				style={value === key ? `background-color: ${s.color}; border-color: ${s.color}` : ''}
				onclick={() => set(key)}
			>
				{s.label}
				{#if !small}<span class="text-[11px] font-medium opacity-80">{s.hint}</span>{/if}
			</button>
		{/each}
	</div>
{/snippet}

{#if writable.length}
	<form
		method="POST"
		action="?reiter=parts&/addPart"
		class="flex flex-col gap-4 card p-4"
		use:enhance={() => {
			saving = true;
			return async ({ result, update }) => {
				await update({ reset: false });
				saving = false;
				if (result.type === 'success') {
					time = '';
					note = '';
					await tick();
					timeInput?.focus();
				}
			};
		}}
	>
		<div class="flex items-center justify-between">
			<h2 class="text-lg font-extrabold">Part <span class="time">{nextNumber}</span></h2>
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
		<input type="hidden" name="section" value={section} />

		{@render sectionPicker(section, (s) => (section = s))}

		<label class="flex flex-col gap-1">
			<span class="label mb-0">Zeit (s) <span class="font-normal">(optional)</span></span>
			<input
				bind:this={timeInput}
				class="time h-16 input text-center text-3xl font-bold placeholder:text-muted/30!"
				name="time"
				inputmode="decimal"
				autocomplete="off"
				placeholder="0.000"
				bind:value={time}
			/>
		</label>
		<input
			class="input"
			name="note"
			maxlength="200"
			placeholder="Kurze Notiz (optional)"
			bind:value={note}
		/>

		{#if form?.action === 'addPart'}<FormError message={form.message} />{/if}
		<button class="btn-primary min-h-14 text-lg" disabled={saving || !athleteId}>
			{saving ? 'Speichert …' : `${SECTIONS[section].label} speichern & nächster Part`}
		</button>
		<p class="-mt-2 text-xs text-muted">
			Parts zählen nicht als Run und nicht für Bestzeiten. Videos dazu lädst du im Reiter „Videos“
			mit „Part“ hoch.
		</p>
	</form>
{/if}

{#if byAthlete.length}
	<div class="flex flex-col gap-3">
		{#each byAthlete as g (g.id)}
			<section class="overflow-hidden card">
				<header class="border-b border-border px-4 py-3">
					<p class="truncate font-bold">{g.label}</p>
					<div class="mt-2 grid grid-cols-3 gap-2">
						{#each SECTION_KEYS as key (key)}
							<div class="rounded-lg bg-surface-2 px-2 py-1.5 text-center">
								<p class="text-[11px] font-semibold" style="color: {SECTIONS[key].color}">
									{SECTIONS[key].label}
								</p>
								<p class="time text-sm font-bold">{formatMs(g.best[key] ?? null)}</p>
							</div>
						{/each}
					</div>
				</header>
				<ul>
					{#each g.parts as p (p.id)}
						<li class="border-b border-border last:border-0">
							<button
								type="button"
								class="flex w-full items-center gap-3 px-4 py-2.5 text-left {canWrite.has(
									p.athlete_id
								)
									? 'hover:bg-surface-2'
									: 'cursor-default'}"
								onclick={() => startEdit(p)}
							>
								<span class="time w-8 text-sm text-muted">#{p.number}</span>
								<span
									class="rounded-full px-2 py-0.5 text-xs font-bold text-white"
									style="background-color: {SECTIONS[p.section].color}"
								>
									{SECTIONS[p.section].label}
								</span>
								<span class="time text-lg font-bold">
									{p.time_ms !== null ? formatMs(p.time_ms) : ''}
								</span>
								<span class="min-w-0 flex-1 truncate text-xs text-muted">{p.note ?? ''}</span>
								{#if videoByPart[p.id]}
									<a
										href="/videos/{videoByPart[p.id]}"
										class="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-text"
										aria-label="Video zu Part {p.number}"
										onclick={(e) => e.stopPropagation()}
									>
										<Video class="size-4" />
									</a>
								{/if}
							</button>
							{#if editing === p.id}
								<div class="flex flex-col gap-3 bg-surface-2 px-4 py-3">
									<form
										method="POST"
										action="?reiter=parts&/updatePart"
										class="flex flex-col gap-3"
										use:enhance={() =>
											async ({ result, update }) => {
												await update({ reset: false });
												if (result.type === 'success') editing = null;
											}}
									>
										<input type="hidden" name="partId" value={p.id} />
										<input type="hidden" name="section" value={edit.section} />
										{@render sectionPicker(edit.section, (s) => (edit.section = s), true)}
										<input
											class="time input bg-surface text-center text-lg"
											name="time"
											inputmode="decimal"
											placeholder="Zeit (optional)"
											aria-label="Zeit"
											bind:value={edit.time}
										/>
										<input
											class="input bg-surface"
											name="note"
											maxlength="200"
											placeholder="Notiz"
											bind:value={edit.note}
										/>
										{#if form?.action === 'updatePart' && form.partId === p.id}<FormError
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
										action="?reiter=parts&/deletePart"
										use:enhance
										onsubmit={(e) => {
											if (!confirm(`Part ${p.number} löschen? Videos bleiben erhalten.`))
												e.preventDefault();
										}}
									>
										<input type="hidden" name="partId" value={p.id} />
										<button class="btn-ghost w-full text-danger hover:text-danger">
											Part löschen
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
	<p class="card p-6 text-center text-sm text-muted">Noch keine Parts eingetragen.</p>
{/if}
