<script lang="ts">
	import { enhance } from '$app/forms';
	import { ArrowLeft, Pencil, Trash2 } from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import FormSuccess from '#lib/components/FormSuccess.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Section from '#lib/components/Section.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const msg = (action: string) =>
		form?.action === action
			? {
					error: 'message' in form ? form.message : null,
					success: 'success' in form ? form.success : null
				}
			: null;

	const coaches = $derived(data.members.filter((m) => m.group_role === 'coach'));
	const athletes = $derived(data.members.filter((m) => m.group_role === 'athlete'));
	let renaming = $state(false);

	const confirmSubmit = (text: string) => (e: SubmitEvent) => {
		if (!confirm(text)) e.preventDefault();
	};
</script>

<svelte:head><title>{data.group.name} · Speed Planner</title></svelte:head>

<PageHeader title={data.group.name} subtitle="Trainingsgruppe">
	{#snippet actions()}
		<a href="/team" class="btn-ghost px-3" aria-label="Zurück zum Team">
			<ArrowLeft class="size-5" />
		</a>
	{/snippet}
</PageHeader>

<div class="mx-auto grid max-w-5xl gap-4 px-4 py-4 md:grid-cols-2 md:px-8">
	<div class="flex flex-col gap-4">
		<Section title="Athlet:innen" count={athletes.length}>
			{@const m = msg('members')}
			<FormError message={m?.error} />
			<FormSuccess message={m?.success} />
			{#if athletes.length}
				<ul class="flex flex-col divide-y divide-border">
					{#each athletes as a (a.id)}
						<li class="flex items-center justify-between gap-2 py-2">
							<span class="truncate font-medium">{a.name}#{a.tag}</span>
							<form
								method="POST"
								action="?/remove"
								use:enhance
								onsubmit={confirmSubmit(`${a.name}#${a.tag} aus der Gruppe entfernen?`)}
							>
								<input type="hidden" name="userId" value={a.id} />
								<button class="btn-ghost min-h-9 px-3 text-sm">Entfernen</button>
							</form>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-muted">Noch niemand in der Gruppe.</p>
			{/if}
		</Section>

		<Section title="Hinzufügen">
			{@const m = msg('add')}
			{#if data.addable.length}
				<form method="POST" action="?/add" class="flex flex-col gap-2" use:enhance>
					<ul class="flex flex-col gap-1">
						{#each data.addable as a (a.id)}
							<li>
								<label
									class="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-2 hover:bg-surface-2"
								>
									<input
										type="checkbox"
										name="athleteId"
										value={a.id}
										class="size-5 rounded border-border bg-surface-2 text-accent focus:ring-accent"
									/>
									<span class="font-medium">{a.name}#{a.tag}</span>
								</label>
							</li>
						{/each}
					</ul>
					<FormError message={m?.error} />
					<FormSuccess message={m?.success} />
					<button class="btn-primary">Ausgewählte hinzufügen</button>
				</form>
			{:else}
				<FormSuccess message={m?.success} />
				<p class="text-sm text-muted">
					Alle deine verbundenen Athlet:innen sind schon in dieser Gruppe. Neue Athlet:innen fügst
					du unter <a href="/team" class="text-accent underline">Team</a> hinzu.
				</p>
			{/if}
		</Section>
	</div>

	<div class="flex flex-col gap-4">
		<Section title="Coaches" count={coaches.length}>
			{@const m = msg('coach')}
			<ul class="mb-3 flex flex-col divide-y divide-border">
				{#each coaches as c (c.id)}
					<li class="flex items-center justify-between gap-2 py-2">
						<span class="truncate font-medium">
							{c.name}#{c.tag}
							{#if c.id === data.group.owner_id}<span class="ml-1 text-xs text-muted">
									(Ersteller)
								</span>{/if}
						</span>
						{#if data.isOwner && c.id !== data.group.owner_id}
							<form
								method="POST"
								action="?/remove"
								use:enhance
								onsubmit={confirmSubmit(`${c.name}#${c.tag} als Coach entfernen?`)}
							>
								<input type="hidden" name="userId" value={c.id} />
								<button class="btn-ghost min-h-9 px-3 text-sm">Entfernen</button>
							</form>
						{/if}
					</li>
				{/each}
				{#each data.pendingCoaches as p (p.id)}
					<li class="flex items-center justify-between gap-2 py-2 text-muted">
						<span class="truncate">{p.other_name}#{p.other_tag}</span>
						<span class="text-xs">eingeladen</span>
					</li>
				{/each}
			</ul>
			{#if data.isOwner}
				<form method="POST" action="?/inviteCoach" class="flex gap-2" use:enhance>
					<input
						class="input flex-1"
						name="riotId"
						placeholder="Coach-ID, z. B. Tom#CO1"
						aria-label="ID des Coaches"
						autocomplete="off"
						autocapitalize="off"
						required
					/>
					<button class="btn-secondary">Einladen</button>
				</form>
			{/if}
			<div class="mt-2"><FormError message={m?.error} /><FormSuccess message={m?.success} /></div>
		</Section>

		<Section title="Gruppe">
			{@const m = msg('rename')}
			<div class="flex flex-col gap-2">
				{#if renaming}
					<form
						method="POST"
						action="?/rename"
						class="flex gap-2"
						use:enhance={() =>
							async ({ result, update }) => {
								await update({ reset: false });
								if (result.type === 'success') renaming = false;
							}}
					>
						<input
							class="input flex-1"
							name="name"
							value={data.group.name}
							maxlength="40"
							aria-label="Gruppenname"
							required
						/>
						<button class="btn-primary">Speichern</button>
					</form>
				{:else}
					<button type="button" class="btn-secondary" onclick={() => (renaming = true)}>
						<Pencil class="size-4" /> Umbenennen
					</button>
				{/if}
				<FormError message={m?.error} />
				<FormSuccess message={m?.success} />
				{#if data.isOwner}
					{@const d = msg('delete')}
					<form
						method="POST"
						action="?/delete"
						use:enhance
						onsubmit={confirmSubmit(
							`Gruppe „${data.group.name}“ wirklich löschen? Alle Trainings der Gruppe werden ebenfalls gelöscht. Das kann nicht rückgängig gemacht werden.`
						)}
					>
						<button class="btn-ghost w-full text-danger hover:text-danger">
							<Trash2 class="size-4" /> Gruppe löschen
						</button>
					</form>
					<FormError message={d?.error} />
				{/if}
			</div>
		</Section>
	</div>
</div>
