<script lang="ts">
	import { enhance } from '$app/forms';
	import FormError from '#lib/components/FormError.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Neues Passwort · Speed Planner</title></svelte:head>

<h1 class="mb-1 text-2xl font-extrabold">Neues Passwort</h1>

{#if data.valid}
	<p class="mb-6 text-sm text-muted">Für <strong class="text-text">{data.id}</strong></p>
	<form method="POST" class="flex flex-col gap-4" use:enhance>
		<FormError message={form?.message} />
		<div>
			<label class="label" for="password">Neues Passwort</label>
			<input
				class="input"
				id="password"
				name="password"
				type="password"
				autocomplete="new-password"
				minlength="8"
				required
			/>
		</div>
		<div>
			<label class="label" for="repeat">Wiederholen</label>
			<input
				class="input"
				id="repeat"
				name="repeat"
				type="password"
				autocomplete="new-password"
				minlength="8"
				required
			/>
		</div>
		<button class="btn-primary mt-2">Passwort speichern</button>
	</form>
{:else}
	<p class="mt-2 text-sm text-muted">
		Dieser Link ist ungültig oder abgelaufen. Bitte deinen Coach um einen neuen Link.
	</p>
	<a href="/login" class="btn-secondary mt-6 w-full">Zum Login</a>
{/if}
