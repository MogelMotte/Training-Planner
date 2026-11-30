<script lang="ts">
	/**
	 * Auswahl „Für wen?“: Gruppe (oder ohne Gruppe) und Athlet:innen bzw. „Alle in der Gruppe“.
	 * Beim Anlegen lassen sich weitere Gruppen hinzufügen (je eigene Athlet:innen-Auswahl).
	 * Schreibt groupId, allAthletes, athleteIds sowie extraGroup / extraAll:<id> / extraAthletes:<id>.
	 */
	import { Plus, X } from '@lucide/svelte';
	import AthleteSelect from './AthleteSelect.svelte';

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

	interface Extra {
		key: number;
		groupId: string;
		allAthletes: boolean;
		athleteIds: string[];
	}
	let extras = $state<Extra[]>([]);
	let nextKey = 0;

	const used = $derived(new Set([groupId, ...extras.map((e) => e.groupId)]));
	const free = $derived(groups.filter((g) => !used.has(g.id)));
	const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? '';
	const athletesOf = (id: string) => groups.find((g) => g.id === id)?.athletes ?? [];

	function onGroupChange() {
		const ids = new Set(options.map((a) => a.id));
		athleteIds = athleteIds.filter((id) => ids.has(id));
		if (!groupId) {
			allAthletes = false;
			extras = [];
		} else if (!athleteIds.length) allAthletes = true;
		extras = extras.filter((e) => e.groupId !== groupId);
	}

	function addExtra() {
		const g = free[0];
		if (g) extras.push({ key: nextKey++, groupId: g.id, allAthletes: true, athleteIds: [] });
	}

	function onExtraChange(e: Extra) {
		e.allAthletes = true;
		e.athleteIds = [];
	}
</script>

<div class="flex flex-col gap-3 card p-3 md:p-4" data-audience>
	{#if canChangeGroup}
		<div>
			<label class="label" for="groupId">Für wen?</label>
			<select
				class="input"
				id="groupId"
				name="groupId"
				bind:value={groupId}
				onchange={onGroupChange}
			>
				{#each groups as g (g.id)}
					<option value={g.id} disabled={extras.some((e) => e.groupId === g.id)}>
						Gruppe „{g.name}“
					</option>
				{/each}
				<option value={null}>{noGroupLabel}</option>
			</select>
		</div>
	{:else}
		<input type="hidden" name="groupId" value={groupId ?? ''} />
		{#if group}<p class="text-sm text-muted">Gruppe „{group.name}“</p>{/if}
	{/if}

	<div>
		<AthleteSelect
			{options}
			inGroup={!!group}
			bind:allAthletes
			bind:athleteIds
			emptyText={group
				? 'In dieser Gruppe sind noch keine Athlet:innen.'
				: 'Du bist noch mit keinen Athlet:innen verbunden.'}
		/>
		{#if !group && noGroupHint}<p class="mt-2 text-xs text-muted">{noGroupHint}</p>{/if}
	</div>

	{#if canChangeGroup && group}
		{#each extras as e, i (e.key)}
			<div class="flex flex-col gap-3 rounded-2xl border border-border p-3" data-extra-group>
				<div class="flex items-center gap-2">
					<select
						class="input min-w-0 flex-1"
						name="extraGroup"
						aria-label="Weitere Gruppe {i + 1}"
						bind:value={e.groupId}
						onchange={() => onExtraChange(e)}
					>
						<option value={e.groupId}>Gruppe „{groupName(e.groupId)}“</option>
						{#each free as g (g.id)}<option value={g.id}>Gruppe „{g.name}“</option>{/each}
					</select>
					<button
						type="button"
						class="grid size-11 shrink-0 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-text"
						aria-label="Gruppe „{groupName(e.groupId)}“ entfernen"
						onclick={() => extras.splice(i, 1)}
					>
						<X class="size-5" />
					</button>
				</div>
				<AthleteSelect
					options={athletesOf(e.groupId)}
					inGroup
					bind:allAthletes={e.allAthletes}
					bind:athleteIds={e.athleteIds}
					allName="extraAll:{e.groupId}"
					idsName="extraAthletes:{e.groupId}"
					emptyText="In dieser Gruppe sind noch keine Athlet:innen."
				/>
			</div>
		{/each}
		{#if free.length}
			<button
				type="button"
				class="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm font-semibold text-muted transition hover:border-accent hover:text-accent"
				onclick={addExtra}
			>
				<Plus class="size-4" /> Weitere Gruppe hinzufügen
			</button>
		{/if}
		{#if extras.length}
			<p class="-mt-2 text-xs text-muted">
				Für jede Gruppe wird ein eigener Eintrag angelegt – danach einzeln bearbeitbar.
			</p>
		{/if}
	{/if}
</div>
