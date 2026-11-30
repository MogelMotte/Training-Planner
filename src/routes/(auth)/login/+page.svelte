<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let loading = $state(false);
	let showHelp = $state(false);
</script>

<svelte:head><title>Anmelden · Speed Planner</title></svelte:head>

<h1 class="mb-1 text-2xl font-extrabold">Anmelden</h1>
<p class="mb-6 text-sm text-muted">Willkommen zurück!</p>

<form
	method="POST"
	class="flex flex-col gap-4"
	use:enhance={() => {
		loading = true;
		return async ({ update }) => {
			await update({ reset: false });
			loading = false;
		};
	}}
>
	<FormError message={form?.message} />
	<div>
		<label class="label" for="email">E-Mail</label>
		<input
			class="input"
			id="email"
			name="email"
			type="email"
			autocomplete="email"
			inputmode="email"
			required
			value={form?.email ?? ''}
		/>
	</div>
	<div>
		<label class="label" for="password">Passwort</label>
		<input
			class="input"
			id="password"
			name="password"
			type="password"
			autocomplete="current-password"
			required
		/>
	</div>
	<button class="btn-primary mt-2" disabled={loading}>
		{loading ? 'Wird angemeldet …' : 'Anmelden'}
	</button>
</form>

<button
	type="button"
	class="mt-4 w-full text-sm text-muted underline"
	onclick={() => (showHelp = !showHelp)}
>
	Passwort vergessen?
</button>
{#if showHelp}
	<p class="mt-2 rounded-xl bg-surface-2 p-3 text-sm text-muted">
		Bitte deinen Coach, dir in der App unter <strong>Team</strong> einen Link zum Zurücksetzen zu erstellen.
		Mit dem Link kannst du ein neues Passwort festlegen.
	</p>
{/if}

<p class="mt-6 text-center text-sm text-muted">
	Noch kein Konto?
	<a class="font-semibold text-accent" href="/registrieren{page.url.search}">Jetzt registrieren</a>
</p>
