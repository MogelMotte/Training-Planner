<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { onMount } from 'svelte';
	import { CircleAlert, Clapperboard, EyeOff, TriangleAlert, Undo2, Unplug } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import SwipeCard from '#lib/components/SwipeCard.svelte';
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

	/** Seitenverhältnis der Aufnahme; hochkant höchstens 70 % der Bildschirmhöhe */
	const videoStyle = (w: number | null, h: number | null) => {
		const ratio = w && h ? `${w} / ${h}` : '16 / 9';
		return `aspect-ratio: ${ratio}; width: min(100%, calc(70dvh * ${ratio}))`;
	};
	/** Falls die Größe nicht gespeichert ist: aus dem Video selbst übernehmen */
	const fitVideo = (e: Event) => {
		const v = e.currentTarget as HTMLVideoElement;
		if (v.videoWidth && v.videoHeight)
			v.setAttribute('style', videoStyle(v.videoWidth, v.videoHeight));
	};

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

	// Ausblenden (nur für mich): sofort aus der Liste nehmen, mit „Rückgängig“
	let hiddenNow = $state<string[]>([]);
	let undo = $state<{ id: string; timer: ReturnType<typeof setTimeout> } | null>(null);
	const shown = $derived(data.recordings.filter((r) => !hiddenNow.includes(r.id)));

	async function setHidden(id: string, hidden: boolean) {
		const body = new FormData();
		body.set('recordingId', id);
		body.set('hidden', hidden ? '1' : '0');
		const res = await fetch('?/hide', {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true' }
		}).catch(() => null);
		const result = (await res?.json().catch(() => null)) as { type?: string } | null;
		return result?.type === 'success';
	}

	async function hide(id: string) {
		hiddenNow = [...hiddenNow, id];
		if (undo) clearTimeout(undo.timer);
		undo = { id, timer: setTimeout(() => (undo = null), 6000) };
		if (!(await setHidden(id, true))) hiddenNow = hiddenNow.filter((x) => x !== id);
		void invalidate('app:aufnahmen');
	}

	async function unhide() {
		if (!undo) return;
		const { id, timer } = undo;
		clearTimeout(timer);
		undo = null;
		await setHidden(id, false);
		await invalidate('app:aufnahmen');
		hiddenNow = hiddenNow.filter((x) => x !== id);
	}

	// Nach rechts wischen = behalten: eine eigene offene Bahn direkt zuordnen, sonst Bahn wählen lassen
	let chooseHint = $state<string | null>(null);
	function keep(recId: string) {
		const card = document.getElementById(`aufnahme-${recId}`);
		const forms = [...(card?.querySelectorAll<HTMLFormElement>('form[data-claim]') ?? [])];
		if (!isCoach && forms.length === 1) forms[0].requestSubmit();
		else {
			chooseHint = recId;
			setTimeout(() => (chooseHint = chooseHint === recId ? null : chooseHint), 4000);
		}
	}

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

<PullToRefresh onRefresh={() => invalidate('app:aufnahmen')}>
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

		{#if shown.length}
			<p class="-mb-1 text-center text-xs text-muted md:hidden">
				← wischen zum Ausblenden · wischen zum Behalten →
			</p>
		{/if}

		{#if !shown.length}
			<EmptyState
				icon={Clapperboard}
				title="Keine offenen Aufnahmen"
				text="Scanne den QR-Code an der Kamera-Station. Rennen, die danach starten, erscheinen hier."
			/>
		{/if}

		{#each shown as rec (rec.id)}
			{@const open = rec.lanes.some((l) => !l.claimed)}
			<SwipeCard onLeft={() => hide(rec.id)} onRight={() => keep(rec.id)}>
				<article
					id="aufnahme-{rec.id}"
					class="overflow-hidden card {chooseHint === rec.id
						? 'ring-2 ring-accent ring-inset'
						: ''}"
				>
					<header class="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
						<div class="min-w-0">
							<p class="font-bold">{formatDateTime(rec.started_at)}</p>
							<p class="truncate text-xs text-muted">
								{MODE_LABELS[rec.mode as RaceMode] ?? rec.mode}
								{#if rec.end_reason && END_REASONS[rec.end_reason]}
									· {END_REASONS[rec.end_reason]}{/if}
							</p>
						</div>
						<div class="flex shrink-0 items-center gap-1">
							<span class="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
								noch {daysLeft(rec.expires_at)}
								{daysLeft(rec.expires_at) === 1 ? 'Tag' : 'Tage'}
							</span>
							<button
								class="grid size-8 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
								title="Für mich ausblenden"
								aria-label="Für mich ausblenden"
								onclick={() => hide(rec.id)}
							>
								<EyeOff class="size-4" />
							</button>
						</div>
					</header>
					{#if chooseHint === rec.id}
						<p
							class="mx-3 mb-2 rounded-xl bg-accent/15 px-3 py-2 text-sm font-semibold text-accent"
						>
							{isCoach
								? 'Wähl unten die Person für die Bahn aus.'
								: 'Welche Bahn bist du? Tipp unten auf „Das bin ich“.'}
						</p>
					{/if}

					{#if open}
						<!-- svelte-ignore a11y_media_has_caption -->
						<!-- im Format der Aufnahme (hochkant bleibt hochkant, ohne schwarze Ränder) -->
						<video
							class="mx-auto block bg-black object-cover"
							style={videoStyle(rec.width, rec.height)}
							onloadedmetadata={fitVideo}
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
										data-claim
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
			</SwipeCard>
		{/each}
	</div>
</PullToRefresh>

<!-- Rückgängig nach dem Ausblenden -->
{#if undo}
	<div
		class="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-text px-4 py-3 text-bg shadow-xl md:bottom-6"
		role="status"
	>
		<span class="text-sm font-semibold">Für dich ausgeblendet</span>
		<button class="text-sm font-bold text-accent" onclick={unhide}>Rückgängig</button>
	</div>
{/if}
