<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { CircleCheck, Upload, X } from '@lucide/svelte';
	import { onDestroy } from 'svelte';
	import { formatMs } from '#lib/runs.ts';
	import { formatBytes, MAX_VIDEO_BYTES } from '#lib/video/limits.ts';
	import type { Trim } from '#lib/video/process.ts';
	import { SECTION_KEYS, SECTIONS, type Section } from '#lib/parts.ts';
	import FormError from './FormError.svelte';
	import VideoTrimmer from './VideoTrimmer.svelte';

	let {
		eventId,
		athletes,
		runs,
		parts = [],
		isWall = false
	}: {
		eventId: string;
		athletes: { id: string; name: string; tag: string }[];
		runs: {
			id: string;
			athlete_id: string;
			number: number;
			time_ms: number | null;
			status: string;
		}[];
		parts?: {
			id: string;
			athlete_id: string;
			number: number;
			section: string;
			time_ms: number | null;
		}[];
		/** Nur bei Wand-Einheiten gibt es Parts */
		isWall?: boolean;
	} = $props();

	type Phase =
		'idle' | 'analyse' | 'optimize' | 'thumbnail' | 'upload' | 'check' | 'done' | 'error';

	// svelte-ignore state_referenced_locally
	let athleteId = $state(athletes[0]?.id ?? '');
	let runId = $state('');
	// Run oder Part? Bei Part: Bereich und optional ein schon eingetragener Part
	let kind = $state<'run' | 'part'>('run');
	let section = $state<Section>('start');
	let partId = $state('');
	let phase = $state<Phase>('idle');
	let progress = $state(0);
	let error = $state('');
	let info = $state('');
	let controller: AbortController | null = null;
	let fileInput = $state<HTMLInputElement | null>(null);

	const busy = $derived(!['idle', 'done', 'error'].includes(phase));
	const athleteRuns = $derived(runs.filter((r) => r.athlete_id === athleteId));
	const athleteParts = $derived(
		parts.filter((p) => p.athlete_id === athleteId && p.section === section)
	);

	const label = $derived(
		{
			idle: '',
			analyse: 'Video wird analysiert …',
			optimize: `Video wird optimiert … ${Math.round(progress * 100)} %`,
			thumbnail: 'Vorschaubild wird erstellt …',
			upload: `Hochladen … ${Math.round(progress * 100)} %`,
			check: 'Video wird geprüft …',
			done: 'Video hochgeladen',
			error: ''
		}[phase]
	);

	function warnOnLeave(e: BeforeUnloadEvent) {
		if (busy) e.preventDefault();
	}

	// Ausgewählte Datei wartet aufs Zuschneiden
	let pending = $state<File | null>(null);

	function onFile(e: Event) {
		const file = (e.currentTarget as HTMLInputElement).files?.[0];
		(e.currentTarget as HTMLInputElement).value = '';
		if (!file) return;
		error = '';
		phase = 'idle';
		pending = file;
	}

	async function process(file: File, trim: Trim | null) {
		pending = null;
		error = '';
		info = '';
		progress = 0;
		controller = new AbortController();
		const signal = controller.signal;
		try {
			phase = 'analyse';
			// Bibliotheken erst laden, wenn sie gebraucht werden
			const [{ prepareVideo }, { uploadVideo }] = await Promise.all([
				import('#lib/video/process.ts'),
				import('#lib/video/upload.ts')
			]);
			const prepared = await prepareVideo(
				file,
				(stage, p) => {
					phase = stage;
					progress = p;
				},
				signal,
				trim
			);
			info = `${prepared.width}×${prepared.height} · ${Math.round(prepared.fps)} FPS · ${formatBytes(prepared.blob.size)}${trim ? ' · zugeschnitten' : prepared.transcoded ? ' (optimiert)' : ''}`;
			phase = 'upload';
			progress = 0;
			await uploadVideo(
				prepared,
				kind === 'part'
					? { eventId, athleteId, runId: null, partId: partId || null, partSection: section }
					: { eventId, athleteId, runId: runId || null },
				(p) => {
					progress = p;
					if (p >= 1) phase = 'check';
				},
				signal
			);
			phase = 'done';
			runId = '';
			partId = '';
			await invalidateAll();
		} catch (err) {
			if (signal.aborted) {
				phase = 'idle';
				return;
			}
			phase = 'error';
			error = err instanceof Error ? err.message : 'Unbekannter Fehler beim Hochladen.';
		} finally {
			controller = null;
		}
	}

	function cancel() {
		controller?.abort();
		phase = 'idle';
	}

	onDestroy(() => controller?.abort());
</script>

<svelte:window onbeforeunload={warnOnLeave} />

<section class="flex flex-col gap-3 card p-4">
	<h2 class="font-bold">Video hochladen</h2>

	{#if athletes.length > 1}
		<div class="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
			{#each athletes as a (a.id)}
				<button
					type="button"
					disabled={busy}
					class="min-h-10 shrink-0 rounded-full border px-4 text-sm font-semibold transition {athleteId ===
					a.id
						? 'border-accent bg-accent/15 text-accent'
						: 'border-border text-muted'}"
					onclick={() => {
						athleteId = a.id;
						runId = '';
						partId = '';
					}}
				>
					{a.name}
				</button>
			{/each}
		</div>
	{:else if athletes.length === 1}
		<p class="text-sm text-muted">Für {athletes[0].name}#{athletes[0].tag}</p>
	{/if}

	{#if isWall}
		<div
			class="grid grid-cols-2 gap-1 rounded-xl bg-surface-2 p-1"
			role="radiogroup"
			aria-label="Art"
		>
			{#each [{ key: 'run', label: 'Ganzer Run' }, { key: 'part', label: 'Part' }] as k (k.key)}
				<button
					type="button"
					role="radio"
					aria-checked={kind === k.key}
					disabled={busy}
					class="rounded-lg py-2 text-sm font-semibold transition {kind === k.key
						? 'bg-surface text-text shadow'
						: 'text-muted'}"
					onclick={() => (kind = k.key as 'run' | 'part')}
				>
					{k.label}
				</button>
			{/each}
		</div>
	{/if}

	{#if kind === 'part'}
		<div class="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Bereich">
			{#each SECTION_KEYS as key (key)}
				{@const sec = SECTIONS[key]}
				<button
					type="button"
					role="radio"
					aria-checked={section === key}
					disabled={busy}
					class="min-h-11 rounded-xl border-2 text-sm font-bold transition {section === key
						? 'text-white'
						: 'border-transparent bg-surface-2 text-muted'}"
					style={section === key
						? `background-color: ${sec.color}; border-color: ${sec.color}`
						: ''}
					onclick={() => {
						section = key;
						partId = '';
					}}
				>
					{sec.label}
				</button>
			{/each}
		</div>
		{#if athleteParts.length}
			<select class="input" aria-label="Mit Part verknüpfen" bind:value={partId} disabled={busy}>
				<option value="">Neuer Part ({SECTIONS[section].label})</option>
				{#each athleteParts as p (p.id)}
					<option value={p.id}>
						Part {p.number} · {SECTIONS[section].label}{p.time_ms !== null
							? ` · ${formatMs(p.time_ms)}`
							: ''}
					</option>
				{/each}
			</select>
		{/if}
	{:else if athleteRuns.length}
		<select class="input" aria-label="Mit Run verknüpfen" bind:value={runId} disabled={busy}>
			<option value="">Ohne Run-Verknüpfung</option>
			{#each athleteRuns as r (r.id)}
				<option value={r.id}>
					Run {r.number} · {r.status === 'valid'
						? formatMs(r.time_ms)
						: r.status === 'fall'
							? 'Fall'
							: 'Fehlstart'}
				</option>
			{/each}
		</select>
	{/if}

	<input
		bind:this={fileInput}
		type="file"
		accept="video/*"
		class="hidden"
		onchange={onFile}
		aria-label="Video auswählen"
	/>

	{#if pending}
		{#key pending}
			<VideoTrimmer
				file={pending}
				onconfirm={(trim: Trim | null) => pending && void process(pending, trim)}
				oncancel={() => (pending = null)}
			/>
		{/key}
	{:else if busy}
		<div class="flex flex-col gap-2 rounded-xl bg-surface-2 p-3" role="status" aria-live="polite">
			<div class="flex items-center justify-between gap-2 text-sm font-semibold">
				<span>{label}</span>
				<button type="button" class="btn-ghost min-h-8 px-2 text-xs" onclick={cancel}>
					<X class="size-4" /> Abbrechen
				</button>
			</div>
			<div class="h-2 overflow-hidden rounded-full bg-border">
				<div
					class="h-full rounded-full bg-accent transition-[width] {phase === 'analyse' ||
					phase === 'thumbnail' ||
					phase === 'check'
						? 'w-1/3 animate-pulse'
						: ''}"
					style={phase === 'optimize' || phase === 'upload'
						? `width: ${Math.max(2, progress * 100)}%`
						: ''}
				></div>
			</div>
			{#if info}<p class="text-xs text-muted">{info}</p>{/if}
			<p class="text-xs text-muted">Bitte die Seite offen lassen, bis der Upload fertig ist.</p>
		</div>
	{:else}
		{#if phase === 'done'}
			<p class="flex items-center gap-2 text-sm font-semibold text-success">
				<CircleCheck class="size-5" /> Video hochgeladen {info ? `(${info})` : ''}
			</p>
		{/if}
		<FormError message={error} />
		<button
			type="button"
			class="btn-primary min-h-12"
			onclick={() => fileInput?.click()}
			disabled={!athleteId}
		>
			<Upload class="size-5" /> Video auswählen
		</button>
		<p class="text-xs text-muted">
			Danach kannst du es zuschneiden. Wird auf deinem Gerät auf max. Full HD (1080p) und 60 FPS
			optimiert. Höchstens
			{MAX_VIDEO_BYTES / 1024 / 1024} MB.
		</p>
	{/if}
</section>
