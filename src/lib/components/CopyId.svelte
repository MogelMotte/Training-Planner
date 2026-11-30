<script lang="ts">
	import { Check, Copy } from '@lucide/svelte';

	let { name, tag }: { name: string; tag: string } = $props();
	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(`${name}#${tag}`);
		} catch {
			// Fallback für ältere Browser
			const ta = document.createElement('textarea');
			ta.value = `${name}#${tag}`;
			document.body.appendChild(ta);
			ta.select();
			document.execCommand('copy');
			ta.remove();
		}
		copied = true;
		setTimeout(() => (copied = false), 1800);
	}
</script>

<button
	type="button"
	onclick={copy}
	class="group flex w-full items-center justify-between gap-3 rounded-2xl bg-surface-2 px-4 py-4 text-left transition active:scale-[0.99]"
	aria-label="ID kopieren"
>
	<span class="min-w-0 truncate text-2xl font-extrabold tracking-tight md:text-3xl">
		{name}<span class="text-accent">#{tag}</span>
	</span>
	<span
		class="flex shrink-0 items-center gap-1 text-sm font-medium {copied
			? 'text-success'
			: 'text-muted'}"
	>
		{#if copied}
			<Check class="size-5" /> Kopiert
		{:else}
			<Copy class="size-5" /> Kopieren
		{/if}
	</span>
</button>
