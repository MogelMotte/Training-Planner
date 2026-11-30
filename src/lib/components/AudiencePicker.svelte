<script lang="ts">
	import { ChevronDown } from '@lucide/svelte';
	import { slide } from 'svelte/transition';
	/**
	 * Auswahl „Für wen?“: Gruppe (oder ohne Gruppe) und Athlet:innen bzw. „Alle in der Gruppe“.
	 * Schreibt die Formularfelder groupId, allAthletes und athleteIds.
	 */
	interface Option {
		id: string;
		label: string;
	}

	let {
		groups,
		connected,
		groupId = $bindable(),
		allAthletes = $bindable(),
		athleteIds = $bindable(),
		canChangeGroup = true,
		noGroupLabel = 'Ohne Gruppe',
		noGroupHint = ''
	}: {
		groups: { id: string; name: string; athletes: Option[] }[];
		connected: Option[];
		groupId: string | null;
		allAthletes: boolean;
		athleteIds: string[];
		canChangeGroup?: boolean;
		noGroupLabel?: string;
		noGroupHint?: string;
	} = $props();

	const group = $derived(groups.find((g) => g.id === groupId) ?? null);
	const options = $derived(group ? group.athletes : connected);

	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();

	const summary = $derived.by(() => {
		if (group && allAthletes)
			return { text: 'Alle in der Gruppe', count: options.length, muted: false };
		const names = options
			.filter((a) => athleteIds.includes(a.id))
			.map((a) => a.label.split('#')[0]);
		if (!names.length) return { text: 'Niemand ausgewählt', count: 0, muted: true };
		return { text: names.join(', '), count: names.length, muted: false };
	});

	const isChecked = (id: string) => (group && allAthletes) || athleteIds.includes(id);

	function toggleAll() {
		allAthletes = !allAthletes;
		if (!allAthletes) athleteIds = [];
	}

	function selectEvery() {
		athleteIds = options.map((a) => a.id);
	}

	function toggleOne(id: string) {
		if (group && allAthletes) {
			// Aus „Alle“ wird eine Einzelauswahl ohne diese Person
			allAthletes = false;
			athleteIds = options.map((a) => a.id).filter((x) => x !== id);
			return;
		}
		athleteIds = athleteIds.includes(id) ? athleteIds.filter((x) => x !== id) : [...athleteIds, id];
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape') open = false;
	}

	function onWindowClick(e: MouseEvent) {
		if (open && root && !root.contains(e.target as Node)) open = false;
	}

	function onGroupChange() {
		const ids = new Set(options.map((a) => a.id));
		athleteIds = athleteIds.filter((id) => ids.has(id));
		if (!groupId) allAthletes = false;
		else if (!athleteIds.length) allAthletes = true;
	}
</script>

{#if canChangeGroup}
	<div>
		<label class="label" for="groupId">Für</label>
		<select class="input" id="groupId" name="groupId" bind:value={groupId} onchange={onGroupChange}>
			{#each groups as g (g.id)}<option value={g.id}>Gruppe „{g.name}“</option>{/each}
			<option value={null}>{noGroupLabel}</option>
		</select>
	</div>
{:else}
	<input type="hidden" name="groupId" value={groupId ?? ''} />
	{#if group}<p class="text-sm text-muted">Gruppe „{group.name}“</p>{/if}
{/if}

<svelte:window onclick={onWindowClick} onkeydown={onKey} />

<div bind:this={root}>
	<span class="label" id="athletes-label">Athlet:innen</span>
	<input type="hidden" name="allAthletes" value={group && allAthletes ? '1' : '0'} />
	{#if !(group && allAthletes)}
		{#each athleteIds as id (id)}<input type="hidden" name="athleteIds" value={id} />{/each}
	{/if}

	{#if options.length}
		<button
			type="button"
			class="flex input items-center justify-between gap-2 border px-3 text-left"
			aria-expanded={open}
			aria-labelledby="athletes-label"
			onclick={() => (open = !open)}
		>
			<span class="min-w-0 truncate {summary.muted ? 'text-muted' : 'font-medium'}">
				{summary.text}
			</span>
			<span class="flex shrink-0 items-center gap-2">
				{#if summary.count}
					<span class="rounded-full bg-accent/15 px-2 py-0.5 text-xs font-bold text-accent">
						{summary.count}
					</span>
				{/if}
				<ChevronDown class="size-5 text-muted transition {open ? 'rotate-180' : ''}" />
			</span>
		</button>

		{#if open}
			<div
				transition:slide={{ duration: 180 }}
				class="mt-2 overflow-hidden rounded-xl border border-border bg-surface-2"
			>
				{#if group}
					<label
						class="flex min-h-12 cursor-pointer items-center gap-3 border-b border-border px-3"
					>
						<input
							type="checkbox"
							class="size-5 rounded border-border bg-surface text-accent focus:ring-accent"
							checked={allAthletes}
							onchange={toggleAll}
						/>
						<span class="font-bold">Alle in der Gruppe</span>
						<span class="ml-auto text-xs text-muted">{options.length}</span>
					</label>
				{:else}
					<div class="flex gap-2 border-b border-border px-3 py-2 text-sm">
						<button type="button" class="font-medium text-accent" onclick={selectEvery}>
							Alle auswählen
						</button>
						<span class="text-muted">·</span>
						<button type="button" class="font-medium text-muted" onclick={() => (athleteIds = [])}>
							Keine
						</button>
					</div>
				{/if}
				<div class="max-h-72 overflow-y-auto">
					{#each options as a (a.id)}
						<label class="flex min-h-12 cursor-pointer items-center gap-3 px-3 hover:bg-surface">
							<input
								type="checkbox"
								class="size-5 rounded border-border bg-surface text-accent focus:ring-accent"
								checked={isChecked(a.id)}
								onchange={() => toggleOne(a.id)}
							/>
							<span class="font-medium">{a.label.split('#')[0]}</span>
							<span class="text-sm text-muted">#{a.label.split('#')[1]}</span>
						</label>
					{/each}
				</div>
				<button
					type="button"
					class="w-full border-t border-border py-3 text-sm font-bold text-accent"
					onclick={() => (open = false)}
				>
					Fertig
				</button>
			</div>
		{/if}
	{:else}
		<p class="text-sm text-muted">
			{group
				? 'In dieser Gruppe sind noch keine Athlet:innen.'
				: 'Du bist noch mit keinen Athlet:innen verbunden.'}
			<a href="/team" class="text-accent underline">Zum Team</a>
		</p>
	{/if}
	{#if !group && noGroupHint}<p class="mt-2 text-xs text-muted">{noGroupHint}</p>{/if}
</div>
