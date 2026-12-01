<script lang="ts">
	/**
	 * Wand-Notizen als Baustellen-Übersicht:
	 * - Chips: ganze Wand oder ein Part, jeweils mit Anzahl Notizen
	 * - links die Wandkarte (bleibt beim Scrollen stehen), Stellen mit Notizen haben eine Zahl
	 * - rechts ein Eingabefeld (zur angetippten Stelle oder allgemein zum Part)
	 *   und alle Notizen als Liste, neueste zuerst – nichts muss aufgeklappt werden
	 * Antippen einer Stelle filtert die Liste, Antippen der Stelle in einer Notiz zeigt sie auf der Wand.
	 */
	import { enhance } from '$app/forms';
	import { MapPin, Pencil, Trash2, X } from '@lucide/svelte';
	import { labelShortDate, todayISO } from '#lib/dates.ts';
	import {
		findSpot,
		noteGroup,
		WALL_NOTE_PARTS,
		type WallNotePart,
		type WallViewKey
	} from '#lib/wall.ts';
	import FormError from './FormError.svelte';
	import WallMap from './WallMap.svelte';

	interface Note {
		id: string;
		athlete_id: string;
		author_id: string;
		author_name: string;
		topic: string;
		spot: string | null;
		date: string;
		text: string;
	}

	let {
		notes,
		canWrite,
		me,
		isAthlete = false,
		form
	}: {
		notes: Note[];
		canWrite: boolean;
		me: string;
		isAthlete?: boolean;
		form: { action?: string; message?: string; id?: string } | null | undefined;
	} = $props();

	const PARTS = Object.keys(WALL_NOTE_PARTS) as WallNotePart[];

	let view = $state<WallViewKey>('alle');
	let spotId = $state<string | null>(null);
	/** Part für allgemeine Notizen, wenn „Ganze Wand“ gewählt ist */
	let generalPart = $state<WallNotePart>('tomoa');
	let editing = $state<string | null>(null);
	let saving = $state(false);
	let listTop = $state<HTMLElement | null>(null);

	const spot = $derived(findSpot(spotId));
	/** Zu welchem Part gehört eine Notiz? (Stelle hat Vorrang; alte Leiter/Mid → Leiter + Mid-Skip) */
	const groupOf = (n: Note) => findSpot(n.spot)?.part ?? noteGroup(n.topic);

	const counts = $derived.by(() => {
		const c: Record<string, number> = {};
		for (const n of notes) if (findSpot(n.spot)) c[n.spot!] = (c[n.spot!] ?? 0) + 1;
		return c;
	});
	const partCount = (p: WallNotePart) => notes.filter((n) => groupOf(n) === p).length;

	const shown = $derived(
		notes.filter((n) => (view === 'alle' || groupOf(n) === view) && (!spotId || n.spot === spotId))
	);

	/** Ziel einer neuen Notiz */
	const target = $derived(
		spot
			? {
					topic: spot.part,
					spot: spot.id,
					label: `${spot.label}${spot.code ? ` · ${spot.code}` : ''}`
				}
			: {
					topic: view === 'alle' ? generalPart : view,
					spot: '',
					label: `Allgemein · ${WALL_NOTE_PARTS[view === 'alle' ? generalPart : view]}`
				}
	);

	function pickView(v: WallViewKey) {
		view = v;
		spotId = null;
	}

	/** Stelle aus einer Notiz auf der Wand zeigen */
	function showSpot(id: string) {
		const s = findSpot(id);
		if (!s) return;
		if (view !== 'alle' && view !== s.part) view = s.part;
		spotId = id;
		listTop?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
	}

	const tagFor = (n: Note) => {
		const s = findSpot(n.spot);
		const part = groupOf(n);
		return s
			? { label: s.label, sub: s.code, spot: s.id }
			: { label: 'Allgemein', sub: part ? WALL_NOTE_PARTS[part] : '', spot: null };
	};

	const confirmDelete = (e: SubmitEvent) => {
		if (!confirm('Diese Notiz löschen?')) e.preventDefault();
	};
</script>

<!-- Ganze Wand oder ein Part -->
<div class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Wandbereich">
	{#each [['alle', 'Ganze Wand'], ...PARTS.map( (p) => [p, WALL_NOTE_PARTS[p]] )] as [key, label] (key)}
		{@const n = key === 'alle' ? notes.length : partCount(key as WallNotePart)}
		<button
			type="button"
			role="tab"
			aria-selected={view === key}
			class="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition {view ===
			key
				? 'border-accent bg-accent/15 text-accent'
				: 'border-border text-muted'}"
			onclick={() => pickView(key as WallViewKey)}
		>
			{label}
			{#if n}<span class="time rounded-full bg-surface-2 px-1.5 text-[11px] text-text">
					{n}
				</span>{/if}
		</button>
	{/each}
</div>

<div
	class="grid items-start gap-3 {view === 'alle'
		? 'grid-cols-[minmax(0,0.55fr)_minmax(0,1.45fr)] md:grid-cols-[200px_1fr]'
		: 'grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] md:grid-cols-[320px_1fr]'}"
>
	<!-- Wandkarte bleibt beim Scrollen stehen -->
	<section class="sticky top-[calc(env(safe-area-inset-top)+4.5rem)] card p-1.5">
		<WallMap {view} {counts} bind:selected={spotId} maxHeight="calc(100dvh - 13rem)" />
	</section>

	<div class="flex min-w-0 flex-col gap-2" bind:this={listTop}>
		{#if canWrite}
			<!-- Neue Notiz: zur angetippten Stelle oder allgemein -->
			<form
				method="POST"
				action="?bereich=wand&/addNote"
				class="flex flex-col gap-2 card p-3"
				use:enhance={() => {
					saving = true;
					return async ({ result, update }) => {
						await update();
						saving = false;
						if (result.type === 'success') (document.activeElement as HTMLElement)?.blur();
					};
				}}
			>
				<input type="hidden" name="area" value="wand" />
				<input type="hidden" name="topic" value={target.topic} />
				<input type="hidden" name="spot" value={target.spot} />
				<input type="hidden" name="date" value={todayISO()} />
				<div class="flex flex-wrap items-center gap-1.5 text-xs">
					<span class="text-muted">Neue Notiz zu</span>
					{#if spot}
						<span
							class="flex items-center gap-1 rounded-full bg-accent/15 py-0.5 pr-1 pl-2 font-bold text-accent"
						>
							<MapPin class="size-3" />{target.label}
							<button
								type="button"
								class="grid size-5 place-items-center rounded-full hover:bg-accent/20"
								aria-label="Stelle abwählen"
								onclick={() => (spotId = null)}
							>
								<X class="size-3" />
							</button>
						</span>
					{:else if view === 'alle'}
						<select
							class="min-h-7 rounded-full border-border bg-surface-2 py-0 pr-7 pl-2 text-xs font-semibold"
							aria-label="Part"
							bind:value={generalPart}
						>
							{#each PARTS as p (p)}<option value={p}>{WALL_NOTE_PARTS[p]}</option>{/each}
						</select>
						<span class="text-muted">oder Stelle antippen</span>
					{:else}
						<span class="rounded-full bg-surface-2 px-2 py-0.5 font-semibold">{target.label}</span>
						<span class="text-muted">· oder Stelle antippen</span>
					{/if}
				</div>
				<textarea
					class="input min-h-20 py-2 text-sm"
					name="text"
					maxlength="2000"
					placeholder={isAthlete ? 'Was hast du gemerkt?' : 'Feedback, Baustelle, Tipp …'}
					required></textarea>
				{#if form?.action === 'addNote'}<FormError message={form.message} />{/if}
				<button class="btn-primary min-h-10 text-sm" disabled={saving}>
					{saving ? 'Speichert …' : 'Notiz speichern'}
				</button>
			</form>
		{/if}

		<div class="flex items-center justify-between gap-2 px-1 pt-1">
			<p class="text-xs font-semibold text-muted">
				{shown.length}
				{shown.length === 1 ? 'Notiz' : 'Notizen'}
				{spot
					? `zu ${spot.label}`
					: view === 'alle'
						? 'an der ganzen Wand'
						: `· ${WALL_NOTE_PARTS[view]}`}
			</p>
			{#if spot}
				<button
					type="button"
					class="text-xs font-semibold text-accent"
					onclick={() => (spotId = null)}
				>
					Alle zeigen
				</button>
			{/if}
		</div>

		{#each shown as n (n.id)}
			{@const tag = tagFor(n)}
			<article
				class="flex flex-col gap-1.5 card p-3 {n.author_id === n.athlete_id
					? ''
					: 'border-l-4 border-l-accent'}"
			>
				<div class="flex items-center justify-between gap-2">
					{#if tag.spot}
						<button
							type="button"
							class="flex min-w-0 items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold hover:bg-accent/15 hover:text-accent {spotId ===
							tag.spot
								? 'bg-accent/15 text-accent'
								: ''}"
							onclick={() => showSpot(tag.spot)}
						>
							<MapPin class="size-3 shrink-0" />
							<span class="truncate">{tag.label}</span>
							<span class="hidden font-normal text-muted min-[440px]:inline">{tag.sub}</span>
						</button>
					{:else}
						<span
							class="truncate rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold text-muted"
						>
							{tag.label}{tag.sub ? ` · ${tag.sub}` : ''}
						</span>
					{/if}
					{#if canWrite && n.author_id === me && editing !== n.id}
						<span class="flex shrink-0">
							<button
								type="button"
								class="btn-ghost min-h-7 px-1.5"
								aria-label="Notiz bearbeiten"
								onclick={() => (editing = n.id)}
							>
								<Pencil class="size-3.5" />
							</button>
							<form
								method="POST"
								action="?bereich=wand&/deleteNote"
								use:enhance
								onsubmit={confirmDelete}
							>
								<input type="hidden" name="id" value={n.id} />
								<button
									class="btn-ghost min-h-7 px-1.5 hover:text-danger"
									aria-label="Notiz löschen"
								>
									<Trash2 class="size-3.5" />
								</button>
							</form>
						</span>
					{/if}
				</div>

				{#if editing === n.id}
					<form
						method="POST"
						action="?bereich=wand&/updateNote"
						class="flex flex-col gap-2"
						use:enhance={() =>
							async ({ result, update }) => {
								await update({ reset: false });
								if (result.type === 'success') editing = null;
							}}
					>
						<input type="hidden" name="id" value={n.id} />
						<input type="hidden" name="date" value={n.date} />
						<textarea class="input min-h-20 py-2 text-sm" name="text" maxlength="2000" required
							>{n.text}</textarea
						>
						{#if form?.action === 'updateNote' && form.id === n.id}<FormError
								message={form.message}
							/>{/if}
						<div class="grid grid-cols-2 gap-2">
							<button
								type="button"
								class="btn-secondary min-h-9 text-sm"
								onclick={() => (editing = null)}
							>
								Abbrechen
							</button>
							<button class="btn-primary min-h-9 text-sm">Speichern</button>
						</div>
					</form>
				{:else}
					<p class="text-sm leading-relaxed whitespace-pre-wrap">{n.text}</p>
				{/if}
				<p class="text-[11px] text-muted">
					{labelShortDate(n.date)} · {n.author_id === me ? 'Du' : n.author_name}{n.author_id ===
					n.athlete_id
						? ' (Athlet:in)'
						: ''}
				</p>
			</article>
		{:else}
			<p
				class="rounded-xl border border-dashed border-border px-3 py-4 text-center text-sm text-muted"
			>
				{spot ? `Noch keine Notiz zu ${spot.label}.` : 'Hier gibt es noch keine Notizen.'}
			</p>
		{/each}
	</div>
</div>
