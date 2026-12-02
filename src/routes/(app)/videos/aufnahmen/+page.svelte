<script lang="ts">
	import { enhance } from '$app/forms';
	import { invalidate } from '$app/navigation';
	import { onMount } from 'svelte';
	import {
		Check,
		CircleAlert,
		Clapperboard,
		EyeOff,
		Play,
		TriangleAlert,
		Undo2,
		Unplug,
		X
	} from '@lucide/svelte';
	import { formatDuration } from '#lib/video/limits.ts';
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

	/** Video, das gerade groß abgespielt wird */
	let playing = $state<(typeof data.recordings)[number] | null>(null);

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
									{c.kind === 'group'
										? `Alle im Training${c.group_name ? ` · ${c.group_name}` : ''}`
										: 'Einzeln'}
								</p>
								<p class="truncate text-xs text-muted">
									{c.event_title || 'Training'} · bis {clock.format(c.expires_at)}
								</p>
							</div>
							{#if c.kind === 'athlete' ? c.athlete_id === data.user.id : isCoach || c.joined_by === data.user.id}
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
			<p class="-mb-1 text-center text-xs text-muted">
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
					class="flex min-h-52 overflow-hidden card sm:min-h-72 {chooseHint === rec.id
						? 'ring-2 ring-accent ring-inset'
						: ''}"
				>
					<!-- links: Video im Hochformat (antippen = groß abspielen) -->
					{#if open}
						<button
							type="button"
							class="group relative w-[min(38%,calc(13rem*var(--r)))] shrink-0 self-stretch overflow-hidden bg-black sm:w-[min(38%,calc(16rem*var(--r)))]"
							style="--r: {rec.width && rec.height ? `${rec.width} / ${rec.height}` : '9 / 16'}"
							onclick={() => (playing = rec)}
							aria-label="Video abspielen"
						>
							{#if rec.has_thumb}
								<img
									src="/api/aufnahmen/{rec.id}/bild"
									alt=""
									class="h-full w-full object-cover"
									loading="lazy"
									draggable="false"
								/>
							{:else}
								<video
									class="pointer-events-none h-full w-full object-cover"
									src="/api/aufnahmen/{rec.id}/datei#t=0.5"
									preload="metadata"
									muted
									playsinline
								></video>
							{/if}
							<span
								class="absolute inset-0 grid place-items-center bg-black/10 transition group-hover:bg-black/25"
							>
								<span
									class="grid size-10 place-items-center rounded-full bg-black/55 text-white backdrop-blur"
								>
									<Play class="ml-0.5 size-5 fill-current" />
								</span>
							</span>
							{#if rec.duration_ms}
								<span
									class="absolute bottom-2 left-2 rounded-md bg-black/60 px-1.5 py-0.5 text-[11px] font-semibold text-white"
								>
									{formatDuration(rec.duration_ms)}
								</span>
							{/if}
						</button>
					{:else}
						<div class="grid w-28 shrink-0 place-items-center self-stretch bg-surface-2 text-muted">
							<Clapperboard class="size-7" />
						</div>
					{/if}

					<!-- rechts: Ergebnis und Zuordnung -->
					<div class="flex min-w-0 flex-1 flex-col gap-1.5 p-2.5 sm:gap-2 sm:p-3">
						<div class="flex items-start justify-between gap-2">
							<div class="min-w-0">
								<p class="text-sm font-bold">{formatDateTime(rec.started_at)}</p>
								<p class="truncate text-[11px] text-muted">
									{MODE_LABELS[rec.mode as RaceMode] ?? rec.mode}
									{#if rec.end_reason && END_REASONS[rec.end_reason]}
										· {END_REASONS[rec.end_reason]}{/if}
								</p>
							</div>
							<button
								class="-mt-1 -mr-1 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-text"
								title="Für mich ausblenden"
								aria-label="Für mich ausblenden"
								onclick={() => hide(rec.id)}
							>
								<EyeOff class="size-4" />
							</button>
						</div>
						{#if chooseHint === rec.id}
							<p class="rounded-lg bg-accent/15 px-2 py-1.5 text-xs font-semibold text-accent">
								{isCoach ? 'Wähl die Person für die Bahn.' : 'Welche Bahn bist du?'}
							</p>
						{/if}

						<div class="flex flex-1 flex-col justify-center gap-2">
							{#each rec.lanes as l (l.lane)}
								{@const m = laneMsg(rec.id, l.lane)}
								{@const self = rec.athletes.find((a) => a.id === data.user.id)}
								{@const sessions = sessionsOf(m)}
								<div class="rounded-xl bg-surface-2 px-2.5 py-2">
									<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
										<!-- Bahn: großer Buchstabe, ohne Farbfläche -->
										<span
											class="w-6 shrink-0 text-center text-3xl leading-none font-black text-text"
										>
											{l.name}
										</span>
										<div class="flex min-w-0 flex-1 items-baseline gap-2">
											<p
												class="time text-2xl leading-none font-extrabold {l.status === 'valid'
													? ''
													: l.status === 'unfinished'
														? 'text-muted'
														: 'text-danger'}"
											>
												{runResultLabel(l.status, l.time_ms)}
											</p>
											<p class="flex items-center gap-1.5 text-[11px] text-muted">
												{#if l.reaction_ms !== null}
													<span class="font-semibold">RT {formatMs(l.reaction_ms)}</span>
												{/if}
												{#if l.uncertain}
													<span class="flex items-center gap-0.5 text-amber-500">
														<TriangleAlert class="size-3" /> prüfen
													</span>
												{/if}
											</p>
										</div>

										{#if l.claimed}
											<div
												class="flex w-full items-center justify-between gap-2 text-xs sm:w-auto sm:max-w-[50%] sm:flex-col sm:items-end sm:justify-start sm:gap-0"
											>
												<strong class="max-w-full truncate">
													{l.claimed_athlete_name ?? 'jemand'}
												</strong>
												{#if l.can_undo}
													<form method="POST" action="?/unclaim" use:enhance={submit}>
														<input type="hidden" name="recordingId" value={rec.id} />
														<input type="hidden" name="lane" value={l.lane} />
														<button
															class="flex items-center gap-1 text-[11px] font-semibold text-muted hover:text-text"
														>
															<Undo2 class="size-3" /> Rückgängig
														</button>
													</form>
												{/if}
											</div>
										{:else if rec.athletes.length}
											<form
												method="POST"
												action="?/claim"
												id="claim-{rec.id}-{l.lane}"
												data-claim
												class="flex w-full items-center gap-1 sm:w-auto sm:max-w-[58%] sm:shrink-0"
												use:enhance={submit}
											>
												<input type="hidden" name="recordingId" value={rec.id} />
												<input type="hidden" name="lane" value={l.lane} />
												<input type="hidden" name="claimKey" value={claimKey(rec.id, l.lane)} />
												{#if isCoach}
													{@const key = `${rec.id}:${l.lane}`}
													<select
														class="input min-h-8 min-w-0 flex-1 px-2 py-0.5 text-sm sm:w-36 sm:flex-none"
														name="athleteId"
														value={picked[key] ?? ''}
														onchange={(e) => (picked[key] = e.currentTarget.value)}
														required
													>
														<option value="" disabled>Person …</option>
														{#each rec.athletes as a (a.id)}
															<option value={a.id}>{a.name}</option>
														{/each}
													</select>
													<button
														class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-accent-contrast"
														aria-label="Zuordnen"
														title="Zuordnen"
													>
														<Check class="size-4" />
													</button>
												{:else if self}
													<input type="hidden" name="athleteId" value={self.id} />
													<button
														class="flex-1 rounded-lg bg-accent px-3 py-1.5 text-sm font-bold whitespace-nowrap text-accent-contrast sm:flex-none"
													>
														Das bin ich
													</button>
												{/if}
											</form>
										{/if}
									</div>
									<!-- selten: Ersatz-Training wählen bzw. Fehlermeldung -->
									{#if m && sessions}
										<label class="mt-2 flex flex-col gap-1">
											<span class="text-[11px] text-muted">{m.message}</span>
											<select
												class="input min-h-8 py-0.5 text-xs"
												name="eventId"
												form="claim-{rec.id}-{l.lane}"
												required
											>
												{#each sessions as s (s.id)}
													<option value={s.id}>
														{s.date}
														{s.start_time ?? ''} · {s.title}
													</option>
												{/each}
											</select>
										</label>
										{#if !sessions.length}
											<p class="mt-1 text-[11px] text-danger">
												Kein passendes Wand-Training – lege im Kalender eins an.
											</p>
										{/if}
									{:else if m && 'message' in m}
										<p class="mt-1 flex items-start gap-1 text-[11px] text-danger">
											<CircleAlert class="mt-0.5 size-3 shrink-0" />
											{m.message}
										</p>
									{/if}
								</div>
							{/each}
						</div>
						<p class="text-[10px] text-muted">
							noch {daysLeft(rec.expires_at)}
							{daysLeft(rec.expires_at) === 1 ? 'Tag' : 'Tage'} verfügbar
						</p>
					</div>
				</article>
			</SwipeCard>
		{/each}
	</div>
</PullToRefresh>

<!-- Video groß abspielen -->
{#if playing}
	{@const p = playing}
	<div
		class="fixed inset-0 z-50 flex flex-col bg-black/95"
		role="dialog"
		aria-modal="true"
		aria-label="Video"
		tabindex="-1"
		onkeydown={(e) => e.key === 'Escape' && (playing = null)}
	>
		<div class="flex items-center justify-between p-3 pt-safe text-white">
			<span class="text-sm font-semibold">{formatDateTime(p.started_at)}</span>
			<button
				class="grid size-10 place-items-center rounded-full bg-white/15"
				onclick={() => (playing = null)}
				aria-label="Schließen"
			>
				<X class="size-5" />
			</button>
		</div>
		<!-- svelte-ignore a11y_media_has_caption -->
		<video
			class="min-h-0 w-full flex-1 object-contain"
			src="/api/aufnahmen/{p.id}/datei"
			poster={p.has_thumb ? `/api/aufnahmen/${p.id}/bild` : undefined}
			controls
			autoplay
			playsinline
		></video>
		<div class="flex justify-center gap-6 p-4 pb-safe text-white">
			{#each p.lanes as l (l.lane)}
				<span class="text-center">
					<span class="block text-[11px] text-white/60">Bahn {l.name}</span>
					<span class="time text-xl font-extrabold">{runResultLabel(l.status, l.time_ms)}</span>
				</span>
			{/each}
		</div>
	</div>
{/if}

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
