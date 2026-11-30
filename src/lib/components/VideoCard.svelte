<script lang="ts">
	import { Play, Timer } from '@lucide/svelte';
	import { labelShortDate } from '#lib/dates.ts';
	import { formatDuration } from '#lib/video/limits.ts';

	let {
		video,
		showDate = false
	}: {
		video: {
			id: string;
			athlete_name: string;
			thumb_key: string | null;
			duration_ms: number | null;
			event_date: string;
			run_label?: string | null;
			event_label?: string | null;
		};
		showDate?: boolean;
	} = $props();
</script>

<a
	href="/videos/{video.id}"
	class="group flex flex-col overflow-hidden card transition hover:border-muted"
>
	<div class="relative aspect-video bg-surface-2">
		{#if video.thumb_key}
			<img
				src="/api/videos/{video.id}/bild"
				alt="Vorschau"
				loading="lazy"
				class="absolute inset-0 size-full object-contain"
			/>
		{/if}
		<span class="absolute inset-0 grid place-items-center">
			<span
				class="grid size-11 place-items-center rounded-full bg-black/55 text-white transition group-hover:scale-110"
			>
				<Play class="ml-0.5 size-5" fill="currentColor" />
			</span>
		</span>
		{#if video.duration_ms}
			<span
				class="time absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1.5 text-xs text-white"
			>
				{formatDuration(video.duration_ms)}
			</span>
		{/if}
	</div>
	<div class="flex flex-col gap-0.5 p-2.5">
		<p class="truncate text-sm font-semibold">{video.athlete_name}</p>
		<p class="flex items-center gap-1 truncate text-xs text-muted">
			{#if showDate}{labelShortDate(video.event_date)}{video.event_label
					? ` · ${video.event_label}`
					: ''}{/if}
			{#if video.run_label}
				{#if showDate}·{/if}
				<Timer class="size-3.5" />{video.run_label}
			{/if}
		</p>
	</div>
</a>
