<script lang="ts">
	/**
	 * „App installieren“: auf Android/Chrome über den Installationsdialog des Browsers,
	 * auf iPhone/iPad mit kurzer Anleitung (Safari bietet keinen Dialog an).
	 */
	import { Download, Share, SquarePlus } from '@lucide/svelte';
	import { onMount } from 'svelte';

	interface InstallPrompt extends Event {
		prompt: () => Promise<void>;
		userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
	}

	let installed = $state(false);
	let prompt = $state<InstallPrompt | null>(null);
	let isIos = $state(false);
	let showIosHelp = $state(false);

	onMount(() => {
		installed =
			window.matchMedia('(display-mode: standalone)').matches ||
			(navigator as Navigator & { standalone?: boolean }).standalone === true;
		isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
		const onPrompt = (e: Event) => {
			e.preventDefault();
			prompt = e as InstallPrompt;
		};
		const onInstalled = () => {
			installed = true;
			prompt = null;
		};
		window.addEventListener('beforeinstallprompt', onPrompt);
		window.addEventListener('appinstalled', onInstalled);
		return () => {
			window.removeEventListener('beforeinstallprompt', onPrompt);
			window.removeEventListener('appinstalled', onInstalled);
		};
	});

	async function install() {
		if (!prompt) return;
		await prompt.prompt();
		await prompt.userChoice;
		prompt = null;
	}
</script>

{#if !installed && (prompt || isIos)}
	<div class="flex flex-col gap-2">
		{#if prompt}
			<button type="button" class="btn-secondary w-full" onclick={install}>
				<Download class="size-5" /> App auf dem Startbildschirm installieren
			</button>
		{:else}
			<button
				type="button"
				class="btn-secondary w-full"
				onclick={() => (showIosHelp = !showIosHelp)}
			>
				<Download class="size-5" /> App auf dem Startbildschirm installieren
			</button>
			{#if showIosHelp}
				<ol class="flex flex-col gap-2 rounded-xl bg-surface-2 p-3 text-sm">
					<li class="flex items-center gap-2">
						1. In Safari unten auf <Share class="size-4 text-accent" /> <strong>Teilen</strong> tippen
					</li>
					<li class="flex items-center gap-2">
						2. <SquarePlus class="size-4 text-accent" /> <strong>Zum Home-Bildschirm</strong> wählen
					</li>
					<li>3. Oben rechts auf <strong>Hinzufügen</strong> tippen</li>
				</ol>
			{/if}
		{/if}
	</div>
{/if}
