<script lang="ts">
	import { Moon, Sun } from '@lucide/svelte';

	let { theme: initial }: { theme: 'dark' | 'light' } = $props();
	// svelte-ignore state_referenced_locally
	let theme = $state(initial);

	async function toggle() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = theme;
		document
			.querySelector('meta[name="theme-color"]')
			?.setAttribute('content', theme === 'dark' ? '#0b0d10' : '#f5f6f8');
		await fetch('/api/theme', { method: 'POST', body: theme });
	}
</script>

<button type="button" class="btn-secondary w-full justify-between" onclick={toggle}>
	<span class="flex items-center gap-2">
		{#if theme === 'dark'}<Moon class="size-5" />{:else}<Sun class="size-5" />{/if}
		Design
	</span>
	<span class="text-muted">{theme === 'dark' ? 'Dunkel' : 'Hell'}</span>
</button>
