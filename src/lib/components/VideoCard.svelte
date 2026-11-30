<script lang="ts">
	import { Play } from '@lucide/svelte';
	import { formatDuration } from '#lib/video/limits.ts';

	let {
		id,
		hasThumb,
		durationMs,
		title,
		subtitle,
		highlight = false
	}: {
		id: string;
		hasThumb: boolean;
		durationMs: number | null;
		title: string;
		subtitle?: string | null;
		highlight?: boolean;
	} = $props();
</script>

<a
	href="/videos/{id}"
	class="group flex flex-col overflow-hidden card transition hover:border-muted"
>
	<div class="relative aspect-video bg-surface-2">
		{#if hasThumb}
			<img
				src="/api/videos/{id}/bild"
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
		{#if durationMs}
			<span
				class="time absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1.5 text-xs text-white"
			>
				{formatDuration(durationMs)}
			</span>
		{/if}
	</div>
	<div class="flex flex-col gap-0.5 p-2.5">
		<p class="truncate text-sm font-semibold {highlight ? 'text-accent' : ''}">{title}</p>
		{#if subtitle}<p class="time text-xs leading-snug break-words text-muted">{subtitle}</p>{/if}
	</div>
</a>
