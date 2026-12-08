<script lang="ts">
	import { enhance } from '$app/forms';
	import { Bell, ChevronRight, LogOut, Users } from '@lucide/svelte';
	import CopyId from '#lib/components/CopyId.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import FormSuccess from '#lib/components/FormSuccess.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Section from '#lib/components/Section.svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import InstallApp from '#lib/components/InstallApp.svelte';
	import { formatRelative } from '#lib/format.ts';
	import { NAME_MAX, NAME_MIN, TAG_MAX, TAG_MIN } from '#lib/riot-id.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const user = $derived(data.user);
	const isCoach = $derived(user.role === 'coach');

	let editId = $state(false);
	let editPassword = $state(false);

	const msg = (action: string) =>
		form?.action === action ? { error: form.message, success: form.success } : null;

	const confirmSubmit = (text: string) => (e: SubmitEvent) => {
		if (!confirm(text)) e.preventDefault();
	};
</script>

<svelte:head><title>Profil · Speed Planner</title></svelte:head>

<PageHeader title="Profil" />

<div class="mx-auto flex max-w-xl flex-col gap-4 px-4 py-4 md:px-8">
	<!-- Eigene ID -->
	<section class="flex flex-col gap-3 card p-4">
		<div class="flex items-center justify-between">
			<span class="text-sm font-medium text-muted">Deine ID</span>
			<span
				class="rounded-full px-3 py-1 text-xs font-bold {isCoach
					? 'bg-accent/15 text-accent'
					: 'bg-surface-2 text-text'}"
			>
				{isCoach ? 'Coach' : 'Athlet:in'}
			</span>
		</div>
		<CopyId name={user.name} tag={user.tag} />
		<p class="text-xs text-muted">
			{isCoach
				? 'Mit dieser ID können dich andere Coaches in eine Gruppe einladen.'
				: 'Gib diese ID deinem Coach, damit er dir eine Anfrage schicken kann.'}
		</p>
	</section>

	<!-- Offene Anfragen -->
	{#if data.requests.length}
		<Section title="Anfragen" count={data.requests.length}>
			{@const m = msg('request')}
			<FormError message={m?.error} />
			<ul class="flex flex-col gap-3">
				{#each data.requests as r (r.id)}
					<li class="rounded-xl bg-surface-2 p-3">
						<p class="font-semibold">{r.other_name}#{r.other_tag}</p>
						<p class="text-sm text-muted">
							{#if r.kind === 'cocoach'}
								lädt dich als Coach in die Gruppe „{r.group_name}“ ein
							{:else}
								möchte dich als Athlet:in hinzufügen{r.group_name
									? ` (Gruppe „${r.group_name}“)`
									: ''}
							{/if}
							· {formatRelative(r.created_at)}
						</p>
						<form method="POST" class="mt-3 grid grid-cols-2 gap-2" use:enhance>
							<input type="hidden" name="id" value={r.id} />
							<button class="btn-secondary" formaction="?/decline">Ablehnen</button>
							<button class="btn-primary" formaction="?/accept">Annehmen</button>
						</form>
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	<!-- Team -->
	{#if isCoach}
		<a href="/team" class="flex items-center gap-4 card p-4 transition hover:border-accent">
			<div class="grid size-12 place-items-center rounded-xl bg-accent/15 text-accent">
				<Users class="size-6" />
			</div>
			<div class="flex-1">
				<p class="font-bold">Athleten & Gruppen</p>
				<p class="text-sm text-muted">Athleten adden, Gruppen verwalten</p>
			</div>
			<ChevronRight class="size-5 text-muted" />
		</a>
	{/if}

	{#if data.coaches.length || !isCoach}
		<Section title="Meine Coaches">
			{@const m = msg('team')}
			<FormError message={m?.error} />
			<FormSuccess message={m?.success} />
			{#if data.coaches.length}
				<ul class="flex flex-col divide-y divide-border">
					{#each data.coaches as c (c.id)}
						<li class="flex items-center justify-between gap-2 py-2">
							<span class="font-medium">{c.name}#{c.tag}</span>
							<form
								method="POST"
								action="?/disconnect"
								use:enhance
								onsubmit={confirmSubmit(`Verbindung mit ${c.name}#${c.tag} wirklich lösen?`)}
							>
								<input type="hidden" name="id" value={c.id} />
								<button class="btn-ghost min-h-9 px-3 text-sm">Lösen</button>
							</form>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-muted">
					Noch kein Coach verbunden. Gib deinem Coach deine ID – du bekommst dann hier eine Anfrage.
					<span class="mt-1 block">
						Du kannst aber auch alles allein nutzen: eigene Trainings im Kalender, Runs, Videos,
						Analyse, Trainingsplanung und Auto-Record.
					</span>
				</p>
			{/if}
		</Section>
	{/if}

	{#if data.groups.length}
		<Section title="Meine Gruppen">
			<ul class="flex flex-col divide-y divide-border">
				{#each data.groups as g (g.id)}
					<li class="flex items-center justify-between gap-2 py-2">
						<div class="min-w-0">
							{#if g.my_role === 'coach' && isCoach}
								<a href="/team/gruppen/{g.id}" class="font-medium hover:text-accent">{g.name}</a>
							{:else}
								<span class="font-medium">{g.name}</span>
							{/if}
							<p class="text-xs text-muted">
								{g.athletes} Athlet:innen · {g.coaches}
								{g.coaches === 1 ? 'Coach' : 'Coaches'}
							</p>
						</div>
						{#if g.owner_id !== user.id}
							<form
								method="POST"
								action="?/leave"
								use:enhance
								onsubmit={confirmSubmit(`Gruppe „${g.name}“ wirklich verlassen?`)}
							>
								<input type="hidden" name="id" value={g.id} />
								<button class="btn-ghost min-h-9 px-3 text-sm">Verlassen</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</Section>
	{/if}

	<!-- Benachrichtigungen -->
	<Section title="Benachrichtigungen">
		{#if data.notifications.length}
			<ul class="flex flex-col gap-2">
				{#each data.notifications as n (n.id)}
					<li class="flex gap-3 rounded-xl px-2 py-2 {n.unread ? 'bg-accent/10' : ''}">
						<Bell class="mt-0.5 size-4 shrink-0 {n.unread ? 'text-accent' : 'text-muted'}" />
						<div class="min-w-0">
							<p class="text-sm">{n.text}</p>
							<p class="text-xs text-muted">{formatRelative(n.created_at)}</p>
						</div>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="text-sm text-muted">Keine Benachrichtigungen.</p>
		{/if}
	</Section>

	<!-- Einstellungen -->
	<Section title="Einstellungen">
		<div class="flex flex-col gap-3">
			<ThemeToggle theme={data.theme} />
			<InstallApp />

			<!-- Rolle -->
			{#if true}
				{@const m = msg('role')}
				<form method="POST" action="?/updateRole" use:enhance class="flex flex-col gap-2">
					<span class="label mb-0">Rolle</span>
					<div class="grid grid-cols-2 gap-2">
						<button
							name="role"
							value="athlete"
							class={!isCoach ? 'btn-primary' : 'btn-secondary'}
							aria-pressed={!isCoach}
						>
							Athlet:in
						</button>
						<button
							name="role"
							value="coach"
							class={isCoach ? 'btn-primary' : 'btn-secondary'}
							aria-pressed={isCoach}
						>
							Coach
						</button>
					</div>
					<FormError message={m?.error} />
					<FormSuccess message={m?.success} />
				</form>
			{/if}

			<!-- ID ändern -->
			{#if true}
				{@const m = msg('id')}
				{#if editId || m?.error}
					<form
						method="POST"
						action="?/updateId"
						class="flex flex-col gap-2 rounded-xl bg-surface-2 p-3"
						use:enhance={() =>
							async ({ result, update }) => {
								await update({ reset: false });
								if (result.type === 'success') editId = false;
							}}
					>
						<span class="label mb-0">ID ändern</span>
						<div class="flex items-stretch gap-2">
							<input
								class="input flex-1 bg-surface"
								name="name"
								aria-label="Name"
								value={user.name}
								minlength={NAME_MIN}
								maxlength={NAME_MAX}
								required
							/>
							<span class="grid place-items-center text-xl font-bold text-muted">#</span>
							<input
								class="input w-24 bg-surface uppercase"
								name="tag"
								aria-label="Tag"
								value={user.tag}
								minlength={TAG_MIN}
								maxlength={TAG_MAX}
								pattern="[A-Za-z0-9]+"
								required
							/>
						</div>
						<FormError message={m?.error} />
						<div class="grid grid-cols-2 gap-2">
							<button type="button" class="btn-secondary" onclick={() => (editId = false)}>
								Abbrechen
							</button>
							<button class="btn-primary">Speichern</button>
						</div>
					</form>
				{:else}
					<button type="button" class="btn-secondary" onclick={() => (editId = true)}>
						Name oder Tag ändern
					</button>
					<FormSuccess message={m?.success} />
				{/if}
			{/if}

			<!-- Passwort -->
			{#if true}
				{@const m = msg('password')}
				{#if editPassword || m?.error}
					<form
						method="POST"
						action="?/changePassword"
						class="flex flex-col gap-2 rounded-xl bg-surface-2 p-3"
						use:enhance={() =>
							async ({ result, update }) => {
								await update();
								if (result.type === 'success') editPassword = false;
							}}
					>
						<label class="label mb-0" for="current">Aktuelles Passwort</label>
						<input
							class="input bg-surface"
							id="current"
							name="current"
							type="password"
							autocomplete="current-password"
							required
						/>
						<label class="label mb-0" for="next">Neues Passwort</label>
						<input
							class="input bg-surface"
							id="next"
							name="next"
							type="password"
							autocomplete="new-password"
							minlength="8"
							required
						/>
						<FormError message={m?.error} />
						<div class="grid grid-cols-2 gap-2">
							<button type="button" class="btn-secondary" onclick={() => (editPassword = false)}>
								Abbrechen
							</button>
							<button class="btn-primary">Speichern</button>
						</div>
					</form>
				{:else}
					<button type="button" class="btn-secondary" onclick={() => (editPassword = true)}>
						Passwort ändern
					</button>
					<FormSuccess message={m?.success} />
				{/if}
			{/if}

			<form method="POST" action="/logout">
				<button class="btn-ghost w-full text-danger hover:text-danger">
					<LogOut class="size-5" /> Abmelden
				</button>
			</form>
		</div>
	</Section>

	<p class="text-center text-xs text-muted">
		Angemeldet als {user.email} · <a href="/status" class="underline">Systemstatus</a>
	</p>
</div>
