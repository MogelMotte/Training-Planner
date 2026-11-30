<script lang="ts">
	import { enhance } from '$app/forms';
	import { ChevronRight, KeyRound, Send, UserPlus, Users } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import FormSuccess from '#lib/components/FormSuccess.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import Section from '#lib/components/Section.svelte';
	import { formatRelative } from '#lib/format.ts';
	import { formatBytes } from '#lib/video/limits.ts';
	import type { PageProps } from './$types';

	const FREE_BYTES = 10 * 1024 * 1024 * 1024;

	let { data, form }: PageProps = $props();

	const msg = (action: string) =>
		form?.action === action
			? {
					error: 'message' in form ? form.message : null,
					success: 'success' in form ? form.success : null
				}
			: null;

	let openAthlete = $state<string | null>(null);
	let copiedLink = $state(false);

	const confirmSubmit = (text: string) => (e: SubmitEvent) => {
		if (!confirm(text)) e.preventDefault();
	};

	async function copyLink(link: string) {
		await navigator.clipboard.writeText(link);
		copiedLink = true;
		setTimeout(() => (copiedLink = false), 1800);
	}
</script>

<svelte:head><title>Team · Speed Planner</title></svelte:head>

<PageHeader title="Team" subtitle="Athleten & Gruppen" />

<div class="mx-auto grid max-w-5xl gap-4 px-4 py-4 md:grid-cols-2 md:px-8">
	<div class="flex flex-col gap-4">
		<!-- Athlet adden -->
		<Section title="Athlet:in hinzufügen">
			{@const m = msg('invite')}
			<form
				method="POST"
				action="?/invite"
				class="flex flex-col gap-3"
				use:enhance={() =>
					async ({ update }) => {
						await update({ reset: false });
					}}
			>
				<div>
					<label class="label" for="riotId">ID der Person (Name#Tag)</label>
					<input
						class="input"
						id="riotId"
						name="riotId"
						placeholder="z. B. Mia#SPD1"
						autocomplete="off"
						autocapitalize="off"
						spellcheck="false"
						required
						value={form && 'riotId' in form ? form.riotId : ''}
					/>
				</div>
				{#if data.groups.length}
					<div>
						<label class="label" for="groupId">Direkt in Gruppe (optional)</label>
						<select class="input" id="groupId" name="groupId">
							<option value="">– keine –</option>
							{#each data.groups as g (g.id)}
								<option value={g.id}>{g.name}</option>
							{/each}
						</select>
					</div>
				{/if}
				<FormError message={m?.error} />
				<FormSuccess message={m?.success} />
				<button class="btn-primary"><Send class="size-5" /> Anfrage senden</button>
				<p class="text-xs text-muted">
					Nur die exakte ID funktioniert. Die Person muss die Anfrage in ihrem Profil annehmen.
				</p>
			</form>
		</Section>

		<!-- Offene Anfragen -->
		{#if data.outgoing.length}
			<Section title="Ausstehende Anfragen" count={data.outgoing.length}>
				{@const m = msg('outgoing')}
				<FormError message={m?.error} />
				<ul class="flex flex-col divide-y divide-border">
					{#each data.outgoing as r (r.id)}
						<li class="flex items-center justify-between gap-2 py-2">
							<div class="min-w-0">
								<p class="truncate font-medium">{r.other_name}#{r.other_tag}</p>
								<p class="text-xs text-muted">
									{r.kind === 'cocoach' ? 'Co-Coach' : 'Athlet:in'}{#if r.group_name}
										· {r.group_name}{/if} · {formatRelative(r.created_at)}
								</p>
							</div>
							<form method="POST" action="?/withdraw" use:enhance>
								<input type="hidden" name="id" value={r.id} />
								<button class="btn-ghost min-h-9 px-3 text-sm">Zurückziehen</button>
							</form>
						</li>
					{/each}
				</ul>
			</Section>
		{/if}

		<!-- Speicher -->
		<Section title="Video-Speicher">
			<p class="text-sm">
				Deine Gruppen: <strong class="time">{formatBytes(data.storage.bytes)}</strong>
				<span class="text-muted">({data.storage.count} Videos)</span>
			</p>
			<div class="mt-2 h-2 overflow-hidden rounded-full bg-surface-2">
				<div
					class="h-full rounded-full bg-accent"
					style="width: {Math.min(100, (data.storage.total / FREE_BYTES) * 100)}%"
				></div>
			</div>
			<p class="mt-1 text-xs text-muted">
				Gesamte App: {formatBytes(data.storage.total)} von {formatBytes(FREE_BYTES)} kostenlosem Speicher
				(Cloudflare R2). Danach ca. 1,5 Cent pro GB und Monat.
			</p>
		</Section>

		<!-- Gruppen -->
		<Section title="Gruppen">
			{@const m = msg('group')}
			{#if data.groups.length}
				<ul class="mb-3 flex flex-col gap-2">
					{#each data.groups as g (g.id)}
						<li>
							<a
								href="/team/gruppen/{g.id}"
								class="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-3 transition hover:bg-border"
							>
								<Users class="size-5 text-accent" />
								<div class="min-w-0 flex-1">
									<p class="truncate font-semibold">{g.name}</p>
									<p class="text-xs text-muted">
										{g.athletes} Athlet:innen · {g.coaches}
										{g.coaches === 1 ? 'Coach' : 'Coaches'}
									</p>
								</div>
								<ChevronRight class="size-5 text-muted" />
							</a>
						</li>
					{/each}
				</ul>
			{/if}
			<form method="POST" action="?/createGroup" class="flex gap-2" use:enhance>
				<input
					class="input flex-1"
					name="name"
					placeholder="Neue Gruppe, z. B. Kader U17"
					aria-label="Name der neuen Gruppe"
					maxlength="40"
					required
				/>
				<button class="btn-primary">Erstellen</button>
			</form>
			<div class="mt-2"><FormError message={m?.error} /><FormSuccess message={m?.success} /></div>
		</Section>
	</div>

	<!-- Verbundene Athleten -->
	<div>
		<Section title="Meine Athlet:innen" count={data.athletes.length}>
			{@const m = msg('athletes')}
			<FormError message={m?.error} />
			<FormSuccess message={m?.success} />
			{#if data.athletes.length}
				<ul class="flex flex-col gap-2">
					{#each data.athletes as a (a.id)}
						<li class="rounded-xl bg-surface-2">
							<button
								type="button"
								class="flex w-full items-center justify-between gap-2 px-3 py-3 text-left"
								onclick={() => (openAthlete = openAthlete === a.id ? null : a.id)}
								aria-expanded={openAthlete === a.id}
							>
								<div class="min-w-0">
									<p class="truncate font-semibold">{a.name}#{a.tag}</p>
									<p class="truncate text-xs text-muted">
										{a.groups.length ? a.groups.join(', ') : 'in keiner Gruppe'}
									</p>
								</div>
								<ChevronRight
									class="size-5 shrink-0 text-muted transition {openAthlete === a.id
										? 'rotate-90'
										: ''}"
								/>
							</button>
							{#if openAthlete === a.id}
								<div class="flex flex-col gap-2 border-t border-border px-3 py-3">
									{#if form?.action === 'reset' && 'athleteId' in form && form.athleteId === a.id}
										<div class="rounded-xl bg-surface p-3 text-sm">
											<p class="mb-2 text-muted">
												Schick diesen Link an {a.name}. Er gilt 24 Stunden und nur einmal:
											</p>
											<p class="mb-2 font-mono text-xs break-all">{form.link}</p>
											<button
												type="button"
												class="btn-secondary w-full"
												onclick={() => copyLink(form.link)}
											>
												{copiedLink ? 'Kopiert ✓' : 'Link kopieren'}
											</button>
										</div>
									{/if}
									<form method="POST" action="?/resetLink" use:enhance>
										<input type="hidden" name="id" value={a.id} />
										<button class="btn-secondary w-full">
											<KeyRound class="size-4" /> Passwort-Reset-Link erstellen
										</button>
									</form>
									<form
										method="POST"
										action="?/disconnect"
										use:enhance
										onsubmit={confirmSubmit(
											`Verbindung mit ${a.name}#${a.tag} wirklich lösen? Die Person wird auch aus deinen Gruppen entfernt.`
										)}
									>
										<input type="hidden" name="id" value={a.id} />
										<button class="btn-ghost w-full text-danger hover:text-danger">
											Verbindung lösen
										</button>
									</form>
								</div>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<EmptyState
					icon={UserPlus}
					title="Noch keine Athlet:innen"
					text="Frag deine Athlet:innen nach ihrer ID (steht in ihrem Profil) und schick ihnen eine Anfrage."
				/>
			{/if}
		</Section>
	</div>
</div>
