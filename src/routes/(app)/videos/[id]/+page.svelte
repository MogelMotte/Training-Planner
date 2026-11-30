<script lang="ts">
	import { enhance } from '$app/forms';
	import { onMount } from 'svelte';
	import { ArrowLeft, CalendarDays, Download, Link2, Share2, Trash2 } from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import { labelShortDate } from '#lib/dates.ts';
	import { formatMs } from '#lib/runs.ts';
	import { formatBytes, formatDuration } from '#lib/video/limits.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const v = $derived(data.video);
	const ratio = $derived(v.width && v.height ? v.width / v.height : 9 / 16);

	// „An App senden“: Teilen-Menü des Handys (z. B. Analyse-App, Fotos, AirDrop, WhatsApp)
	let canShareFiles = $state(false);
	let sharing = $state(false);
	let shareError = $state('');
	onMount(() => {
		try {
			canShareFiles =
				typeof navigator.canShare === 'function' &&
				navigator.canShare({ files: [new File([''], 'x.mp4', { type: 'video/mp4' })] });
		} catch {
			canShareFiles = false;
		}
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

<div class="mx-auto flex max-w-3xl flex-col gap-4 pt-safe pb-8 md:px-8 md:pt-6">
	<!-- Kopf -->
	<div class="flex items-center gap-2 px-4 pt-2 md:px-0">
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

	<!-- Player: Hochformat ohne Ränder, dahinter das Vorschaubild weichgezeichnet -->
	<div class="relative isolate overflow-hidden bg-black md:rounded-3xl">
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
			class="mx-auto block bg-black shadow-2xl md:my-4 md:rounded-2xl"
			style="aspect-ratio: {ratio}; width: min(100%, calc(72dvh * {ratio}));"
			src="/api/videos/{v.id}/datei"
			poster={v.thumb ? `/api/videos/${v.id}/bild` : undefined}
			controls
			playsinline
			preload="metadata"
		></video>
	</div>

	<div class="flex flex-col gap-4 px-4 md:px-0">
		<!-- Ergebnis -->
		{#if v.run}
			<div class="flex items-center gap-3 card p-4">
				<span class="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-bold text-muted">
					Run {v.run.number}
				</span>
				{#if v.run.status === 'valid'}
					<span class="time text-3xl font-extrabold">{formatMs(v.run.timeMs)}</span>
				{:else}
					<span
						class="text-xl font-extrabold {v.run.status === 'fall'
							? 'text-amber-500'
							: 'text-danger'}"
					>
						{v.run.status === 'fall' ? 'Fall' : 'Fehlstart'}
					</span>
				{/if}
				{#if v.run.reactionMs !== null}
					<span class="ml-auto text-right">
						<span class="block text-xs text-muted">Reaktion</span>
						<span class="time text-lg font-bold">{formatMs(v.run.reactionMs)}</span>
					</span>
				{/if}
			</div>
		{/if}

		<!-- Aktionen -->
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

		<!-- Technische Daten, dezent -->
		<p class="time flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-muted">
			<span>{v.width}×{v.height}</span>
			<span>{v.fps ? Math.round(v.fps) : '–'} FPS</span>
			<span>{formatDuration(v.duration_ms)}</span>
			<span>{formatBytes(v.size_bytes)}</span>
		</p>

		<FormError message={form?.message} />

		{#if data.canManage}
			<section class="flex flex-col gap-3 card p-4">
				{#if data.runs.length}
					<form method="POST" action="?/link" use:enhance class="flex flex-col gap-2">
						<label class="label mb-0 flex items-center gap-1.5" for="runId">
							<Link2 class="size-4" /> Verknüpfter Run
						</label>
						<div class="flex gap-2">
							<select class="input flex-1" id="runId" name="runId" value={v.run_id ?? ''}>
								<option value="">Kein Run</option>
								{#each data.runs as r (r.id)}<option value={r.id}>{r.label}</option>{/each}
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
	</div>
</div>
