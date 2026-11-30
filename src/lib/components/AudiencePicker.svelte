<script lang="ts">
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

<fieldset>
	<legend class="label">Athlet:innen</legend>
	{#if group}
		<label
			class="mb-2 flex min-h-11 cursor-pointer items-center gap-3 rounded-xl bg-surface-2 px-3"
		>
			<input
				type="checkbox"
				class="size-5 rounded border-border bg-surface text-accent focus:ring-accent"
				bind:checked={allAthletes}
			/>
			<span class="font-medium">Alle in der Gruppe</span>
		</label>
	{/if}
	<input type="hidden" name="allAthletes" value={group && allAthletes ? '1' : '0'} />
	{#if !group || !allAthletes}
		{#if options.length}
			<div class="flex flex-wrap gap-2">
				{#each options as a (a.id)}
					<label
						class="flex min-h-10 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm font-medium transition has-checked:border-accent has-checked:bg-accent/15 has-checked:text-accent {athleteIds.includes(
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
							bind:group={athleteIds}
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
		{#if !group && noGroupHint}<p class="mt-2 text-xs text-muted">{noGroupHint}</p>{/if}
	{/if}
</fieldset>
