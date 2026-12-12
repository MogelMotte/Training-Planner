<script lang="ts">
	import { enhance } from '$app/forms';
	import { Camera, CircleCheck, Info, Plus, UserPlus, Unplug, Users } from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { labelDayMonth, labelWeekdayShort } from '#lib/dates.ts';
	import { TIME_ZONE } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const isCoach = $derived(data.user.role === 'coach');
	const clock = new Intl.DateTimeFormat('de-CH', {
		timeZone: TIME_ZONE,
		hour: '2-digit',
		minute: '2-digit'
	});

	// Coaches: Gruppe wählen; Athlet:innen: einzeln
	let groupId = $state('');
	$effect.pre(() => {
		if (!groupId && data.options?.groups.length) groupId = data.options.groups[0].id;
	});
	const group = $derived(data.options?.groups.find((g) => g.id === groupId) ?? null);
	const choice = $derived(isCoach ? group : (data.options?.individual ?? null));

	// Training: gerade angelegtes, sonst Vorschlag
	let eventId = $state('');
	const created = $derived(form?.action === 'createSession' ? form.created : null);
	$effect.pre(() => {
		const list = choice?.sessions ?? [];
		if (created && list.some((s) => s.id === created.id)) eventId = created.id;
		else if (!list.some((s) => s.id === eventId) && !(isCoach ? false : eventId === ''))
			// Athlet:innen: ohne passendes Training → „nur in meine Videos“
			eventId = choice?.suggested ?? (isCoach ? (list[0]?.id ?? '') : '');
	});

	// Athlet:innen: nur für mich oder für alle im Training (dann reicht ein Scan für alle)
	const selected = $derived(choice?.sessions.find((s) => s.id === eventId) ?? null);
	const canShare = $derived(!isCoach && !!selected?.can_share);
	let forAll = $state(true);
	// Coaches: ganzes Training oder einzelne Athlet:innen (ohne Training)
	let coachMode = $state<'training' | 'einzeln'>('training');
	let picked = $state<string[]>([]);
	$effect.pre(() => {
		if (isCoach && !data.options?.groups.length) coachMode = 'einzeln';
	});
	const kind = $derived(
		isCoach
			? coachMode === 'einzeln'
				? 'athletes'
				: 'group'
			: canShare && forAll
				? 'training'
				: 'athlete'
	);
	const canSubmit = $derived(
		kind === 'athletes' ? picked.length > 0 : !!eventId || kind === 'athlete'
	);

	let showCreate = $state(false);
	$effect.pre(() => {
		if (isCoach && choice && !choice.sessions.length) showCreate = true;
	});
	$effect.pre(() => {
		if (created) showCreate = false;
	});

	const joined = $derived(form?.action === 'join' && 'joined' in form ? form.joined : null);
	const msg = (action: string) =>
		form?.action === action && 'message' in form ? form.message : null;

	const sessionLabel = (s: { title: string; date: string; start_time: string | null }) =>
		`${labelWeekdayShort(s.date)} ${labelDayMonth(s.date)}${s.start_time ? ` · ${s.start_time}` : ''} · ${s.title}`;
</script>

<svelte:head><title>Kamera-Station · Speed Planner</title></svelte:head>

<PageHeader title="Kamera-Station" subtitle="Mit der Station verbinden" />

<div class="mx-auto flex max-w-xl flex-col gap-4 px-4 py-4 md:px-8">
	{#if joined}
		<section class="flex flex-col items-center gap-3 card p-6 text-center">
			<CircleCheck class="size-12 text-success" />
			<h2 class="text-lg font-bold">Verbunden</h2>
			<p class="text-sm text-muted">
				{#if joined.added !== null}
					{joined.added === 1 ? '1 Person bekommt' : `${joined.added} Personen bekommen`} die Videos.
				{/if}
				Rennen, die ab jetzt starten, werden aufgenommen. Die Verbindung endet automatisch um
				<strong class="text-text">{clock.format(joined.expiresAt)}</strong>.
			</p>
			<a class="btn-primary" href="/videos/aufnahmen">Zu den Aufnahmen</a>
		</section>
	{:else if data.codeError}
		<section class="flex flex-col gap-2 card p-4">
			<FormError message={data.codeError} />
		</section>
	{:else if data.options}
		<section
			class="flex items-start gap-3 rounded-2xl border border-accent/30 bg-accent/10 p-4 text-sm"
		>
			<Info class="mt-0.5 size-5 shrink-0 text-accent" />
			<div class="flex flex-col gap-1">
				<p class="font-semibold">Gut zu wissen</p>
				<p class="text-muted">
					Es reicht, wenn eine Person scannt und „Alle im Training“ wählt – dann bekommen alle
					Teilnehmenden die Videos. Die Kamera filmt beide Bahnen in einem Video; jede Aufnahme ist
					3 Tage lang für alle Verbundenen (und deren Coaches) sichtbar, bis die Bahnen zugeordnet
					sind. Du bekommst nur Rennen, die nach dem Beitreten beginnen.
				</p>
			</div>
		</section>

		{#if isCoach && !data.options.groups.length && !data.athletes.length}
			<p class="card p-4 text-sm text-muted">
				Du hast noch keine Gruppe als Coach. Lege zuerst unter „Team“ eine Gruppe an.
			</p>
		{:else if !choice && !isCoach}
			<p class="card p-4 text-sm text-muted">Hier gibt es nichts zu verbinden.</p>
		{:else}
			<form
				method="POST"
				action="?/join"
				class="flex flex-col gap-4 card p-4"
				use:enhance={() =>
					({ update }) =>
						update({ reset: false })}
			>
				<input type="hidden" name="code" value={data.code} />
				<input type="hidden" name="kind" value={kind} />

				{#if isCoach}
					<div class="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
						<button
							type="button"
							class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition {coachMode ===
							'training'
								? 'bg-surface text-text shadow'
								: 'text-muted'}"
							onclick={() => (coachMode = 'training')}
						>
							<Users class="size-4" /> Training
						</button>
						<button
							type="button"
							class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition {coachMode ===
							'einzeln'
								? 'bg-surface text-text shadow'
								: 'text-muted'}"
							onclick={() => (coachMode = 'einzeln')}
						>
							<UserPlus class="size-4" /> Einzelne Athlet:innen
						</button>
					</div>
				{/if}

				{#if kind === 'athletes'}
					<fieldset class="flex flex-col gap-1.5">
						<legend class="mb-1.5 text-sm font-medium text-muted">Wer bekommt die Videos?</legend>
						{#if data.athletes.length}
							<ul class="flex max-h-72 flex-col gap-1 overflow-y-auto">
								{#each data.athletes as a (a.id)}
									<li>
										<label
											class="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm font-medium"
										>
											<input
												type="checkbox"
												name="athleteId"
												value={a.id}
												bind:group={picked}
												class="size-5 accent-accent"
											/>
											{a.name}
										</label>
									</li>
								{/each}
							</ul>
						{:else}
							<p class="text-sm text-muted">Du bist noch mit keinen Athlet:innen verbunden.</p>
						{/if}
						<span class="text-xs text-muted">
							Ohne Training: Die Ausgewählten bekommen die Videos direkt in ihre Videogalerie (unter
							„Kamera-Station“ von heute) – sie müssen nichts scannen.
						</span>
					</fieldset>
				{:else if isCoach}
					<label class="flex flex-col gap-1.5">
						<span class="flex items-center gap-2 text-sm font-medium text-muted">
							<Users class="size-4" /> Für Gruppe
						</span>
						<select class="input" name="groupId" bind:value={groupId}>
							{#each data.options.groups as g (g.id)}
								<option value={g.id}>{g.name} ({g.athletes})</option>
							{/each}
						</select>
					</label>
					<p class="-mt-2 text-xs text-muted">
						Alle Athlet:innen des gewählten Trainings bekommen die Videos – sie müssen den QR-Code
						nicht selbst scannen.
					</p>
				{/if}

				{#if choice && kind !== 'athletes' && (choice.sessions.length || !isCoach)}
					<label class="flex flex-col gap-1.5">
						<span class="text-sm font-medium text-muted">Training</span>
						<select class="input" name="eventId" bind:value={eventId}>
							{#if !isCoach}
								<option value="">Ohne Training – nur in meine Videos</option>
							{/if}
							{#each choice.sessions as s (s.id)}
								<option value={s.id}>
									{sessionLabel(s)}{s.id === choice.suggested ? ' (Vorschlag)' : ''}
								</option>
							{/each}
						</select>
						{#if choice.ambiguous}
							<span class="text-xs text-amber-500">
								Mehrere Trainings passen – bitte prüf die Auswahl.
							</span>
						{:else if !isCoach && !eventId}
							<span class="text-xs text-muted">
								Deine Videos landen direkt in deiner Videogalerie (unter „Kamera-Station“ von heute)
								– ganz ohne Coach oder Gruppe. Du kannst auch ein Training auswählen.
							</span>
						{:else if !choice.suggested}
							<span class="text-xs text-muted">
								Kein Training passt gerade zeitlich – wähl eins aus oder lege ein neues an.
							</span>
						{/if}
					</label>
				{/if}

				{#if !isCoach}
					<fieldset class="flex flex-col gap-1.5">
						<legend class="mb-1.5 text-sm font-medium text-muted">Wer bekommt die Videos?</legend>
						<div class="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1">
							<button
								type="button"
								class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition {kind ===
								'training'
									? 'bg-surface text-text shadow'
									: 'text-muted'} disabled:opacity-40"
								disabled={!canShare}
								onclick={() => (forAll = true)}
							>
								<Users class="size-4" /> Alle im Training{canShare && selected?.participants
									? ` (${selected.participants})`
									: ''}
							</button>
							<button
								type="button"
								class="flex items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-semibold transition {kind ===
								'athlete'
									? 'bg-surface text-text shadow'
									: 'text-muted'}"
								onclick={() => (forAll = false)}
							>
								<Camera class="size-4" /> Nur ich
							</button>
						</div>
						<span class="text-xs text-muted">
							{#if kind === 'training'}
								Alle, die in diesem Training eingetragen sind, bekommen die Videos – nur du musst
								scannen.
							{:else if !selected}
								Ohne Training gehen die Videos nur an dich.
							{:else if !canShare}
								In diesem Training bist nur du eingetragen.
							{:else}
								Nur du bekommst die Videos.
							{/if}
						</span>
					</fieldset>
				{/if}

				<FormError message={msg('join')} />
				<button class="btn-primary" disabled={!canSubmit}>Verbinden</button>
			</form>

			<!-- Neues Training anlegen -->
			<section class="card p-4" class:hidden={kind === 'athletes' || !choice}>
				{#if showCreate}
					<form
						method="POST"
						action="?/createSession"
						class="flex flex-col gap-3"
						use:enhance={() =>
							({ update }) =>
								update({ reset: false })}
					>
						<h2 class="font-bold">Neues Wand-Training</h2>
						{#if isCoach}<input type="hidden" name="groupId" value={groupId} />{/if}
						<label class="flex flex-col gap-1.5">
							<span class="text-sm font-medium text-muted">Datum</span>
							<input class="input" type="date" name="date" value={data.newSession.date} required />
						</label>
						<div class="grid grid-cols-2 gap-2">
							<label class="flex flex-col gap-1.5">
								<span class="text-sm font-medium text-muted">Von</span>
								<input
									class="input"
									type="time"
									name="startTime"
									value={data.newSession.start}
									required
								/>
							</label>
							<label class="flex flex-col gap-1.5">
								<span class="text-sm font-medium text-muted">Bis</span>
								<input class="input" type="time" name="endTime" value={data.newSession.end} />
							</label>
						</div>
						<FormError message={msg('createSession')} />
						<div class="grid grid-cols-2 gap-2">
							{#if choice?.sessions.length}
								<button type="button" class="btn-secondary" onclick={() => (showCreate = false)}>
									Abbrechen
								</button>
							{/if}
							<button class="btn-primary {choice?.sessions.length ? '' : 'col-span-2'}">
								Anlegen
							</button>
						</div>
					</form>
				{:else}
					<button
						type="button"
						class="flex w-full items-center gap-2 text-sm font-semibold text-accent"
						onclick={() => (showCreate = true)}
					>
						<Plus class="size-4" /> Neues Training anlegen
					</button>
				{/if}
			</section>
		{/if}
	{/if}

	{#if data.connections.length}
		<section class="card p-4">
			<h2 class="mb-3 font-bold">Aktive Verbindungen</h2>
			<FormError message={msg('leave')} />
			<ul class="flex flex-col gap-2">
				{#each data.connections as c (c.id)}
					<li class="flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
						<div class="min-w-0">
							<p class="truncate font-semibold">
								{c.kind === 'group'
									? `Alle im Training${c.group_name ? ` · ${c.group_name}` : ''}`
									: c.athlete_id === data.user.id
										? 'Du (einzeln)'
										: (c.athlete_name ?? 'Athlet:in')}
							</p>
							<p class="truncate text-xs text-muted">
								{c.event_title || 'Training'} · bis {clock.format(c.expires_at)}
							</p>
						</div>
						{#if c.kind === 'athlete' ? c.athlete_id === data.user.id || c.joined_by === data.user.id : isCoach || c.joined_by === data.user.id}
							<form method="POST" action="?/leave" use:enhance>
								<input type="hidden" name="id" value={c.id} />
								<button class="btn-secondary flex items-center gap-1.5 text-sm">
									<Unplug class="size-4" /> Trennen
								</button>
							</form>
						{/if}
					</li>
				{/each}
			</ul>
		</section>
	{/if}
</div>
