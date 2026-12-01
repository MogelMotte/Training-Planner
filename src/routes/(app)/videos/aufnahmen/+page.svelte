<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { onMount } from 'svelte';
	import { CircleAlert, Clapperboard, TriangleAlert, Undo2, Unplug } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import FormError from '#lib/components/FormError.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { TIME_ZONE, formatDateTime } from '#lib/format.ts';
	import { formatMs, runResultLabel } from '#lib/runs.ts';
	import { MODE_LABELS, type RaceMode } from '#lib/station/scstw.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const isCoach = $derived(data.user.role === 'coach');
	const clock = new Intl.DateTimeFormat('de-CH', {
		timeZone: TIME_ZONE,
		hour: '2-digit',
		minute: '2-digit'
	});

	const END_REASONS: Record<string, string> = {
		aborted: 'Abgebrochen',
		timeout: 'Automatisch gestoppt',
		manual: 'Von Hand gestoppt',
		interrupted: 'Verbindung unterbrochen',
		unsupported: 'Modus nicht unterstützt'
	};

	// Gleicher Schlüssel pro Bahn, solange die Seite offen ist → Wiederholungen sind idempotent
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- nur Speicher, nicht für die Anzeige
	const claimKeys = new Map<string, string>();
	const claimKey = (rec: string, lane: number) => {
		const k = `${rec}:${lane}`;
		if (!claimKeys.has(k)) claimKeys.set(k, crypto.randomUUID());
		return claimKeys.get(k)!;
	};

	// gewählte Person pro Bahn (Coaches)
	let picked = $state<Record<string, string>>({});

	const laneMsg = (rec: string, lane: number) =>
		form && 'recordingId' in form && form.recordingId === rec && form.lane === lane ? form : null;

	type SessionOption = { id: string; title: string; date: string; start_time: string | null };
	const sessionsOf = (m: unknown) =>
		m && typeof m === 'object' && 'sessions' in m && Array.isArray(m.sessions)
			? (m.sessions as SessionOption[])
			: null;

	const daysLeft = (expires: number) => Math.max(0, Math.ceil((expires - data.now) / 86_400_000));

	// Automatisch aktualisieren (neue Aufnahmen, Zuordnungen von anderen) – nicht während ein
	// Video läuft oder ein Formular offen ist
	let busy = $state(false);
	onMount(() => {
		const t = setInterval(() => {
			if (document.hidden || busy) return;
			const playing = [...document.querySelectorAll('video')].some((v) => !v.paused);
			if (!playing) void invalidate('app:aufnahmen');
		}, 15_000);
		return () => clearInterval(t);
	});

	const submit = () => {
		busy = true;
		return async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
			await update({ reset: false });
			busy = false;
		};
	};
</script>

<svelte:head><title>Aufnahmen · Speed Planner</title></svelte:head>

<PageHeader title="Aufnahmen" subtitle="Von der Kamera-Station – Bahn zuordnen" />

<div class="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-4 md:px-8">
	{#if data.connections.length}
		<section class="card p-4">
			<h2 class="mb-3 flex items-center gap-2 font-bold">
				<span class="size-2.5 animate-pulse rounded-full bg-success"></span> Verbunden
			</h2>
			{#if form?.action === 'leave' && 'message' in form}<FormError message={form.message} />{/if}
			<ul class="flex flex-col gap-2">
				{#each data.connections as c (c.id)}
					<li class="flex items-center justify-between gap-3 rounded-xl bg-surface-2 p-3">
						<div class="min-w-0">
							<p class="truncate font-semibold">
								{c.kind === 'group' ? `Gruppe ${c.group_name ?? ''}` : 'Einzeln'}
							</p>
							<p class="truncate text-xs text-muted">
								{c.event_title || 'Training'} · bis {clock.format(c.expires_at)}
							</p>
						</div>
						{#if c.kind === 'athlete' ? c.athlete_id === data.user.id : isCoach}
							<form method="POST" action="?/leave" use:enhance={submit}>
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

	{#if !data.recordings.length}
		<EmptyState
			icon={Clapperboard}
			title="Keine offenen Aufnahmen"
			text="Scanne den QR-Code an der Kamera-Station. Rennen, die danach starten, erscheinen hier."
		/>
	{/if}

	{#each data.recordings as rec (rec.id)}
		{@const open = rec.lanes.some((l) => !l.claimed)}
		<article class="overflow-hidden card">
			<header class="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
				<div class="min-w-0">
					<p class="font-bold">{formatDateTime(rec.started_at)}</p>
					<p class="truncate text-xs text-muted">
						{MODE_LABELS[rec.mode as RaceMode] ?? rec.mode}
						{#if rec.end_reason && END_REASONS[rec.end_reason]}
							· {END_REASONS[rec.end_reason]}{/if}
					</p>
				</div>
				<span class="shrink-0 rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
					noch {daysLeft(rec.expires_at)}
					{daysLeft(rec.expires_at) === 1 ? 'Tag' : 'Tage'}
				</span>
			</header>

			{#if open}
				<!-- svelte-ignore a11y_media_has_caption -->
				<video
					class="aspect-video w-full bg-black object-contain"
					controls
					playsinline
					preload="metadata"
					poster={rec.has_thumb ? `/api/aufnahmen/${rec.id}/bild` : undefined}
					src={`/api/aufnahmen/${rec.id}/datei`}
				></video>
			{/if}

			<div class="grid gap-2 p-3 {rec.lanes.length > 1 ? 'sm:grid-cols-2' : ''}">
				{#each rec.lanes as l (l.lane)}
					{@const m = laneMsg(rec.id, l.lane)}
					{@const self = rec.athletes.find((a) => a.id === data.user.id)}
					{@const sessions = sessionsOf(m)}
					<div class="flex flex-col gap-2 rounded-xl bg-surface-2 p-3">
						<div class="flex items-baseline justify-between gap-2">
							<span class="text-xs font-bold tracking-wide text-muted uppercase">
								Bahn {l.name}
							</span>
							{#if l.reaction_ms !== null}
								<span class="text-xs text-muted">RT {formatMs(l.reaction_ms)}</span>
							{/if}
						</div>
						<p class="time text-2xl font-extrabold">{runResultLabel(l.status, l.time_ms)}</p>
						{#if l.note}<p class="text-xs text-muted">{l.note}</p>{/if}
						{#if l.uncertain}
							<p class="flex items-start gap-1.5 text-xs text-amber-500">
								<TriangleAlert class="mt-0.5 size-3.5 shrink-0" />
								Unklar, ob hier jemand geklettert ist – bitte im Video prüfen.
							</p>
						{/if}

						{#if l.claimed}
							<div class="flex items-center justify-between gap-2 border-t border-border pt-2">
								<p class="min-w-0 truncate text-sm">
									<span class="text-muted">Zugeordnet:</span>
									<strong>{l.claimed_athlete_name ?? 'jemand'}</strong>
								</p>
								{#if l.can_undo}
									<form method="POST" action="?/unclaim" use:enhance={submit}>
										<input type="hidden" name="recordingId" value={rec.id} />
										<input type="hidden" name="lane" value={l.lane} />
										<button class="btn-ghost flex items-center gap-1 text-xs">
											<Undo2 class="size-3.5" /> Rückgängig
										</button>
									</form>
								{/if}
							</div>
						{:else if rec.athletes.length}
							<form
								method="POST"
								action="?/claim"
								class="flex flex-col gap-2 border-t border-border pt-2"
								use:enhance={submit}
							>
								<input type="hidden" name="recordingId" value={rec.id} />
								<input type="hidden" name="lane" value={l.lane} />
								<input type="hidden" name="claimKey" value={claimKey(rec.id, l.lane)} />
								{#if isCoach}
									{@const key = `${rec.id}:${l.lane}`}
									<select
										class="input"
										name="athleteId"
										value={picked[key] ?? ''}
										onchange={(e) => (picked[key] = e.currentTarget.value)}
										required
									>
										<option value="" disabled>Athlet:in wählen …</option>
										{#each rec.athletes as a (a.id)}
											<option value={a.id}>{a.name}</option>
										{/each}
									</select>
								{:else if self}
									<input type="hidden" name="athleteId" value={self.id} />
								{/if}
								{#if m && sessions}
									<label class="flex flex-col gap-1">
										<span class="text-xs text-muted">{m.message}</span>
										<select class="input" name="eventId" required>
											{#each sessions as s (s.id)}
												<option value={s.id}>
													{s.date}
													{s.start_time ?? ''} · {s.title}
												</option>
											{/each}
										</select>
									</label>
									{#if !sessions.length}
										<p class="text-xs text-danger">
											Kein passendes Wand-Training gefunden – lege im Kalender eins an.
										</p>
									{/if}
								{:else if m && 'message' in m}
									<p class="flex items-start gap-1.5 text-xs text-danger">
										<CircleAlert class="mt-0.5 size-3.5 shrink-0" />
										{m.message}
									</p>
								{/if}
								{#if isCoach || self}
									<button class="btn-primary text-sm">
										{isCoach ? 'Zuordnen' : 'Das bin ich'}
									</button>
								{/if}
							</form>
						{/if}
					</div>
				{/each}
			</div>
		</article>
	{/each}
</div>
