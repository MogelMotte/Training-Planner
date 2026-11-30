<script lang="ts">
	import { enhance } from '$app/forms';
	import { ArrowLeft, CalendarDays, Trash2 } from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import { labelShortDate } from '#lib/dates.ts';
	import { formatBytes, formatDuration } from '#lib/video/limits.ts';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const v = $derived(data.video);
</script>

<svelte:head><title>Video · {v.athlete} · Speed Planner</title></svelte:head>

<div class="mx-auto flex max-w-3xl flex-col gap-4 px-4 pt-safe pb-8 md:px-8 md:pt-6">
	<div class="flex items-center gap-2 pt-2">
		<a
			href="/einheit/{v.event_id}?reiter=videos"
			class="btn-ghost min-h-10 px-2"
			aria-label="Zurück zur Einheit"
		>
			<ArrowLeft class="size-6" />
		</a>
		<div class="min-w-0">
			<h1 class="truncate text-lg font-extrabold">{v.athlete}</h1>
			<p class="truncate text-sm text-muted">{labelShortDate(v.event_date)} · {v.event_label}</p>
		</div>
	</div>

	<!-- svelte-ignore a11y_media_has_caption -->
	<video
		class="max-h-[70dvh] w-full rounded-2xl bg-black"
		src="/api/videos/{v.id}/datei"
		poster={v.thumb ? `/api/videos/${v.id}/bild` : undefined}
		controls
		playsinline
		preload="metadata"
	></video>

	<div class="grid grid-cols-2 gap-3 card p-4 text-sm sm:grid-cols-4">
		<div>
			<p class="text-xs text-muted">Auflösung</p>
			<p class="time">{v.width}×{v.height}</p>
		</div>
		<div>
			<p class="text-xs text-muted">Bildrate</p>
			<p class="time">{v.fps ? Math.round(v.fps) : '–'} FPS</p>
		</div>
		<div>
			<p class="text-xs text-muted">Dauer</p>
			<p class="time">{formatDuration(v.duration_ms)}</p>
		</div>
		<div>
			<p class="text-xs text-muted">Größe</p>
			<p class="time">{formatBytes(v.size_bytes)}</p>
		</div>
	</div>

	<FormError message={form?.message} />

	{#if data.canManage}
		{#if data.runs.length}
			<form method="POST" action="?/link" use:enhance class="flex flex-col gap-2 card p-4">
				<label class="label mb-0" for="runId">Verknüpfter Run</label>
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
		<form
			method="POST"
			action="?/delete"
			use:enhance
			onsubmit={(e) => {
				if (!confirm('Dieses Video wirklich löschen?')) e.preventDefault();
			}}
		>
			<button class="btn-ghost w-full text-danger hover:text-danger">
				<Trash2 class="size-4" /> Video löschen
			</button>
		</form>
	{:else if v.run_id}
		<p class="text-sm text-muted">{data.runs.find((r) => r.id === v.run_id)?.label}</p>
	{/if}

	<a href="/einheit/{v.event_id}" class="btn-secondary">
		<CalendarDays class="size-4" /> Zur Einheit
	</a>
</div>
