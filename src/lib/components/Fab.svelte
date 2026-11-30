<script lang="ts">
	import { Plus } from '@lucide/svelte';

	let {
		href,
		onclick,
		label = 'Neuer Eintrag'
	}: { href?: string; onclick?: () => void; label?: string } = $props();
</script>

<svelte:element
	this={href ? 'a' : 'button'}
	{href}
	{onclick}
	type={href ? undefined : 'button'}
	role={href ? undefined : 'button'}
	aria-label={label}
	title={label}
	class="fixed right-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 grid size-14 place-items-center rounded-full bg-accent text-accent-contrast shadow-lg shadow-black/30 transition hover:bg-accent-strong active:scale-95 md:right-8 md:bottom-8"
>
	<Plus class="size-7" strokeWidth={2.6} />
</svelte:element>
