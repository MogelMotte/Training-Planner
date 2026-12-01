<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import {
		ArrowLeft,
		CalendarDays,
		Download,
		Link2,
		ScanSearch,
		Share2,
		Trash2
	} from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import VideoImmersive from '#lib/components/VideoImmersive.svelte';
	import { labelShortDate } from '#lib/dates.ts';
	import { assistColor, formatMs, runResultLabel } from '#lib/runs.ts';
	import { isSection, SECTION_KEYS, SECTIONS } from '#lib/parts.ts';
	import { formatBytes, formatDuration } from '#lib/video/limits.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const v = $derived(data.video);
	// Echte Anzeige-Größe aus dem Video (berücksichtigt gedrehte Handyvideos)
	let natW = $state(0);
	let natH = $state(0);
	const ratio = $derived(
		natW && natH ? natW / natH : v.width && v.height ? v.width / v.height : 9 / 16
	);

	// „An App senden“: Teilen-Menü des Handys (z. B. Analyse-App, Fotos, AirDrop, WhatsApp)
	let canShareFiles = $state(false);
	let sharing = $state(false);
	let shareError = $state('');
	// Handy-Ansicht erst nach dem Laden festlegen (Server kennt die Bildschirmgröße nicht)
	let mobile = $state(false);
	onMount(() => {
		// Analyse schon im Hintergrund vorbereiten – dann ist sie beim Antippen sofort da
		const prep = setTimeout(() => {
			void import('#lib/video/frame-store.ts').then((m) =>
				m.prepareFrames(v.id, `/api/videos/${v.id}/datei`)
			);
		}, 800);
		const mq = window.matchMedia('(max-width: 767px)');
		mobile = mq.matches;
		const onChange = () => (mobile = mq.matches);
		mq.addEventListener('change', onChange);
		try {
			canShareFiles =
				typeof navigator.canShare === 'function' &&
				navigator.canShare({ files: [new File([''], 'x.mp4', { type: 'video/mp4' })] });
		} catch {
			canShareFiles = false;
		}
		return () => {
			clearTimeout(prep);
			mq.removeEventListener('change', onChange);
		};
	});

	async function share() {
		sharing = true;
		shareError = '';
		try {
			const res = await fetch(`/api/videos/${v.id}/datei`);
			if (!res.ok) throw new Error();
			const file = new File([await res.blob()], v.file_name, { type: 'video/mp4' });
			await navigator.share({ files: [file], title: v.file_name });
		} catch (err) {
			if (!(err instanceof DOMException && err.name === 'AbortError'))
				shareError = 'Teilen hat nicht geklappt. Nutze stattdessen „Herunterladen“.';
		} finally {
			sharing = false;
		}
	}
</script>

<svelte:head><title>Video · {v.athlete} · Speed Planner</title></svelte:head>

{#snippet result()}
	{#if v.part}
		{@const sec = isSection(v.part.section) ? SECTIONS[v.part.section] : null}
		<div class="flex items-center gap-3">
			<span
				class="rounded-full px-2.5 py-1 text-xs font-bold text-white"
				style="background-color: {sec?.color ?? '#64748b'}"
			>
				Part {v.part.number} · {sec?.label ?? v.part.section}
			</span>
			{#if v.part.timeMs !== null}
				<span class="time text-3xl font-extrabold">{formatMs(v.part.timeMs)}</span>
			{/if}
			<span class="ml-auto text-sm text-muted">{v.athlete.split('#')[0]}</span>
		</div>
	{:else if v.run}
		<div class="flex items-center gap-3">
			<span class="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold text-muted">
				Run {v.run.number}
			</span>
			{#if v.run.status === 'valid'}
				<span class="time text-3xl font-extrabold">{formatMs(v.run.timeMs)}</span>
				{#if v.run.assistKg !== null}
					<span
						class="time rounded-full px-2 py-0.5 text-xs font-bold text-white"
						style="background-color: {assistColor(v.run.assistKg)}"
						title="Mit Entlastung – zählt nicht für Bestzeiten"
					>
						↑{v.run.assistKg} kg
					</span>
				{/if}
			{:else}
				<span
					class="text-xl font-extrabold {v.run.status === 'fall'
						? 'text-amber-500'
						: v.run.status === 'false_start'
							? 'text-danger'
							: 'text-muted'}"
				>
					{runResultLabel(v.run.status, null)}
				</span>
			{/if}
			{#if v.run.reactionMs !== null}
				<span class="ml-auto text-right">
					<span class="block text-xs text-muted">Reaktion</span>
					<span class="time text-lg font-bold">{formatMs(v.run.reactionMs)}</span>
				</span>
			{/if}
		</div>
	{:else}
		<div class="flex items-center justify-between gap-3">
			<span class="font-bold">{v.athlete.split('#')[0]}</span>
			<span class="text-sm text-muted">Ohne Run</span>
		</div>
	{/if}
{/snippet}

{#snippet details()}
	<a href="/videos/{v.id}/analyse" class="btn-secondary min-h-12 font-bold">
		<ScanSearch class="size-5" /> Analysieren – Bild für Bild, Zeichnen, Stoppuhr
	</a>
	<div class="grid gap-2 {canShareFiles ? 'grid-cols-2' : 'grid-cols-1'}">
		<a href="/api/videos/{v.id}/datei?download=1" download={v.file_name} class="btn-primary">
			<Download class="size-5" /> Herunterladen
		</a>
		{#if canShareFiles}
			<button type="button" class="btn-secondary" onclick={share} disabled={sharing}>
				<Share2 class="size-5" />
				{sharing ? 'Wird vorbereitet …' : 'An App senden'}
			</button>
		{/if}
	</div>
	<FormError message={shareError} />

	<p class="time flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted">
		<span>{natW && natH ? `${natW}×${natH}` : `${v.width}×${v.height}`}</span>
		<span>{v.fps ? Math.round(v.fps) : '–'} FPS</span>
		<span>{formatDuration(v.duration_ms)}</span>
		<span>{formatBytes(v.size_bytes)}</span>
	</p>

	<FormError message={form?.message} />

	{#if data.canManage}
		<section class="flex flex-col gap-3 card p-4">
			{#if data.runs.length || data.isWall}
				<form method="POST" action="?/link" use:enhance class="flex flex-col gap-2">
					<label class="label mb-0 flex items-center gap-1.5" for="runId-{v.id}">
						<Link2 class="size-4" /> Gehört zu
					</label>
					<div class="flex gap-2">
						<select class="input min-w-0 flex-1" id="runId-{v.id}" name="link" value={v.link}>
							<option value="">Nichts (ohne Verknüpfung)</option>
							{#if data.runs.length}
								<optgroup label="Runs">
									{#each data.runs as r (r.id)}<option value="run:{r.id}">{r.label}</option>{/each}
								</optgroup>
							{/if}
							{#if data.isWall}
								<optgroup label="Parts">
									{#each data.parts as p (p.id)}<option value="part:{p.id}">
											{p.label}
										</option>{/each}
									{#each SECTION_KEYS as key (key)}
										<option value="neu:{key}">Neuer Part · {SECTIONS[key].label}</option>
									{/each}
								</optgroup>
							{/if}
						</select>
						<button class="btn-secondary">Speichern</button>
					</div>
					{#if form && 'linked' in form}<p class="text-sm text-success">Gespeichert.</p>{/if}
				</form>
			{/if}
			<div class="flex gap-2">
				<a href="/einheit/{v.event_id}" class="btn-secondary flex-1 text-sm">
					<CalendarDays class="size-4" /> Zur Einheit
				</a>
				<form
					method="POST"
					action="?/delete"
					use:enhance
					onsubmit={(e) => {
						if (!confirm('Dieses Video wirklich löschen?')) e.preventDefault();
					}}
				>
					<button class="btn-ghost text-sm text-danger hover:text-danger">
						<Trash2 class="size-4" /> Löschen
					</button>
				</form>
			</div>
		</section>
	{:else}
		<a href="/einheit/{v.event_id}" class="btn-secondary">
			<CalendarDays class="size-4" /> Zur Einheit
		</a>
	{/if}
{/snippet}

{#if mobile}
	<!-- Handy: Video im Vollbild, Details zum Hochziehen -->
	<VideoImmersive
		src="/api/videos/{v.id}/datei"
		poster={v.thumb ? `/api/videos/${v.id}/bild` : undefined}
		title={v.athlete.split('#')[0]}
		subtitle="{labelShortDate(v.event_date)} · {v.event_label}"
		backHref="/einheit/{v.event_id}?reiter=videos"
		analyseHref="/videos/{v.id}/analyse"
		peek={result}
	>
		{@render details()}
	</VideoImmersive>
{:else}
	<div
		class="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-safe pb-8 max-md:hidden md:px-8 md:pt-6"
	>
		<div class="flex items-center gap-2 pt-2 md:pt-0">
			<a
				href="/einheit/{v.event_id}?reiter=videos"
				class="btn-ghost min-h-10 px-2"
				aria-label="Zurück zur Einheit"
			>
				<ArrowLeft class="size-6" />
			</a>
			<div class="min-w-0 flex-1">
				<h1 class="truncate text-lg font-extrabold">{v.athlete.split('#')[0]}</h1>
				<p class="truncate text-sm text-muted">{labelShortDate(v.event_date)} · {v.event_label}</p>
			</div>
		</div>

		<!-- Player: ohne Ränder, dahinter das Vorschaubild weichgezeichnet -->
		<div class="relative isolate overflow-hidden rounded-3xl bg-black">
			{#if v.thumb}
				<img
					src="/api/videos/{v.id}/bild"
					alt=""
					aria-hidden="true"
					class="absolute inset-0 -z-10 size-full scale-125 object-cover opacity-50 blur-2xl"
				/>
			{/if}
			<!-- svelte-ignore a11y_media_has_caption -->
			<video
				class="mx-auto my-4 block rounded-2xl shadow-2xl"
				style="aspect-ratio: {ratio}; width: min(calc(100% - 2rem), calc(72dvh * {ratio}));"
				src="/api/videos/{v.id}/datei"
				poster={v.thumb ? `/api/videos/${v.id}/bild` : undefined}
				controls
				playsinline
				preload="metadata"
				bind:videoWidth={natW}
				bind:videoHeight={natH}
			></video>
		</div>

		<div class="card p-4">{@render result()}</div>
		{@render details()}
	</div>
{/if}
