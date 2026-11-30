<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	let {
		icon: Icon,
		title,
		text,
		children
	}: {
		icon?: Component<{ class?: string }>;
		title: string;
		text?: string;
		children?: Snippet;
	} = $props();
</script>

<div class="flex flex-col items-center gap-3 card px-6 py-12 text-center">
	{#if Icon}
		<div class="grid size-14 place-items-center rounded-2xl bg-accent/15 text-accent">
			<Icon class="size-7" />
		</div>
	{/if}
	<h2 class="text-lg font-bold">{title}</h2>
	{#if text}<p class="max-w-sm text-sm text-muted">{text}</p>{/if}
	{#if children}<div class="mt-2">{@render children()}</div>{/if}
</div>
