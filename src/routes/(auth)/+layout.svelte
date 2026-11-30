<script lang="ts">
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<div class="flex min-h-dvh flex-col items-center justify-center px-4 py-10 pt-safe">
	<a href="/" class="mb-8 flex items-center gap-3">
		<img src="/favicon.svg" alt="" class="size-11" />
		<span class="text-2xl font-extrabold tracking-tight">Speed Planner</span>
	</a>
	<div class="w-full max-w-sm card p-6">
		{@render children()}
	</div>
</div>
