<script lang="ts">
	import { CircleAlert } from '@lucide/svelte';

	let { message }: { message?: string | null } = $props();
</script>

{#if message}
	<p
		class="flex items-start gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
		role="alert"
	>
		<CircleAlert class="mt-0.5 size-4 shrink-0" />
		<span>{message}</span>
	</p>
{/if}
