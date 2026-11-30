<script lang="ts">
	import PageHeader from '#lib/components/PageHeader.svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Profil · Speed Planner</title></svelte:head>

<PageHeader title="Profil" />

<div class="mx-auto flex max-w-xl flex-col gap-4 px-4 py-4 md:px-8">
	<section class="card p-4">
		<h2 class="mb-1 font-bold">Anmeldung</h2>
		<p class="text-sm text-muted">Login, Registrierung und deine Name#Tag-ID folgen in Phase 2.</p>
	</section>

	<section class="flex flex-col gap-3 card p-4">
		<h2 class="font-bold">Einstellungen</h2>
		<ThemeToggle theme={data.theme} />
	</section>

	<a href="/status" class="text-center text-sm text-muted underline">Systemstatus</a>
</div>
