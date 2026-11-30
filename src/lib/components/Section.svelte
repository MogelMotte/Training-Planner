<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		count,
		children,
		actions
	}: { title: string; count?: number; children: Snippet; actions?: Snippet } = $props();
</script>

<section class="card p-4">
	<div class="mb-3 flex items-center justify-between gap-2">
		<h2 class="flex items-center gap-2 font-bold">
			{title}
			{#if count}
				<span class="rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-accent-contrast">
					{count}
				</span>
			{/if}
		</h2>
		{#if actions}{@render actions()}{/if}
	</div>
	{@render children()}
</section>
