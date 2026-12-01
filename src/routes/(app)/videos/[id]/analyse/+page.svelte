<script lang="ts">
	import VideoAnalyzer from '#lib/components/VideoAnalyzer.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Analyse · {data.video.title} · Speed Planner</title></svelte:head>

<VideoAnalyzer
	videoId={data.video.id}
	src="/api/videos/{data.video.id}/datei"
	poster={data.video.thumb ? `/api/videos/${data.video.id}/bild` : undefined}
	title={data.video.title}
	subtitle={data.video.subtitle}
	closeHref="/videos/{data.video.id}"
/>
