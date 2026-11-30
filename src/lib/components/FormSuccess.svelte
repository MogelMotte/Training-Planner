<script lang="ts">
	import { CircleCheck } from '@lucide/svelte';

	let { message }: { message?: string | null } = $props();
</script>

{#if message}
	<p
		class="flex items-start gap-2 rounded-xl border border-success/40 bg-success/10 px-3 py-2 text-sm text-success"
		role="status"
	>
		<CircleCheck class="mt-0.5 size-4 shrink-0" />
		<span>{message}</span>
	</p>
{/if}
