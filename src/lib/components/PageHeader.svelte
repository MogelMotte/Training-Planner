<script lang="ts">
	import type { Snippet } from 'svelte';

	let { title, subtitle, actions }: { title: string; subtitle?: string; actions?: Snippet } =
		$props();
</script>

<header
	class="sticky top-0 z-20 border-b border-border bg-bg/90 pt-safe backdrop-blur md:static md:border-0 md:bg-transparent"
>
	<div class="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3 md:px-8 md:py-6">
		<div class="min-w-0">
			<h1 class="truncate text-xl font-extrabold tracking-tight md:text-3xl">{title}</h1>
			{#if subtitle}<p class="truncate text-sm text-muted">{subtitle}</p>{/if}
		</div>
		{#if actions}<div class="flex shrink-0 items-center gap-2">{@render actions()}</div>{/if}
	</div>
</header>
