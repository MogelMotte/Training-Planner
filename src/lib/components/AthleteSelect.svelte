<script lang="ts">
	/**
	 * Aufklappbare Athlet:innen-Auswahl mit „Alle in der Gruppe“ und Mehrfachauswahl.
	 * Schreibt die Formularfelder `allName` ('1'/'0') und `idsName` (mehrfach).
	 */
	import { ChevronDown } from '@lucide/svelte';
	import { slide } from 'svelte/transition';

	interface Option {
		id: string;
		label: string;
	}

	let {
		options,
		inGroup,
		allAthletes = $bindable(),
		athleteIds = $bindable(),
		allName = 'allAthletes',
		idsName = 'athleteIds',
		label = 'Athlet:innen',
		emptyText
	}: {
		options: Option[];
		inGroup: boolean;
		allAthletes: boolean;
		athleteIds: string[];
		allName?: string;
		idsName?: string;
		label?: string;
		emptyText: string;
	} = $props();

	const uid = $props.id();
	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();

	const all = $derived(inGroup && allAthletes);
	const summary = $derived.by(() => {
		if (all) return { text: 'Alle in der Gruppe', count: options.length, muted: false };
		const names = options
			.filter((a) => athleteIds.includes(a.id))
			.map((a) => a.label.split('#')[0]);
		if (!names.length) return { text: 'Niemand ausgewählt', count: 0, muted: true };
		return { text: names.join(', '), count: names.length, muted: false };
	});

	function toggleAll() {
		allAthletes = !allAthletes;
		if (!allAthletes) athleteIds = [];
	}

	function toggleOne(id: string) {
		if (all) {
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
</script>

<svelte:window onclick={onWindowClick} onkeydown={onKey} />

<div bind:this={root}>
	<span class="label" id="{uid}-label">{label}</span>
	<input type="hidden" name={allName} value={all ? '1' : '0'} />
	{#if !all}
		{#each athleteIds as id (id)}<input type="hidden" name={idsName} value={id} />{/each}
	{/if}

	{#if options.length}
		<button
			type="button"
			class="flex input items-center justify-between gap-2 border px-3 text-left"
			aria-expanded={open}
			aria-labelledby="{uid}-label"
			data-athlete-select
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
				{#if inGroup}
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
						<button
							type="button"
							class="font-medium text-accent"
							onclick={() => (athleteIds = options.map((a) => a.id))}
						>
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
								checked={all || athleteIds.includes(a.id)}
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
			{emptyText}
			<a href="/team" class="text-accent underline">Zum Team</a>
		</p>
	{/if}
</div>
