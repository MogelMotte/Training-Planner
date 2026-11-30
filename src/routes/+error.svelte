<script lang="ts">
	import { page } from '$app/state';

	const titles: Record<number, string> = {
		403: 'Kein Zugriff',
		404: 'Nicht gefunden',
		429: 'Kurz durchatmen',
		500: 'Etwas ist schiefgelaufen'
	};
</script>

<svelte:head><title>{titles[page.status] ?? 'Fehler'} · Speed Planner</title></svelte:head>

<div class="flex min-h-dvh flex-col items-center justify-center gap-4 px-6 text-center">
	<p class="time text-5xl font-extrabold text-accent">{page.status}</p>
	<h1 class="text-2xl font-extrabold">{titles[page.status] ?? 'Fehler'}</h1>
	<p class="max-w-sm text-muted">
		{page.status === 500
			? 'Bitte versuch es gleich nochmal.'
			: (page.error?.message ?? 'Unbekannter Fehler.')}
	</p>
	<a href="/kalender" class="btn-primary">Zur Startseite</a>
</div>
