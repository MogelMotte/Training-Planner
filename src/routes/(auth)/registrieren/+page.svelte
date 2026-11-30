<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { Dumbbell, Megaphone } from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import { NAME_MAX, NAME_MIN, TAG_MAX, TAG_MIN } from '#lib/riot-id.ts';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
	let loading = $state(false);
	// svelte-ignore state_referenced_locally
	let role = $state(form?.role ?? 'athlete');
	// svelte-ignore state_referenced_locally
	let name = $state(form?.name ?? '');
	// svelte-ignore state_referenced_locally
	let tag = $state(form?.tag ?? '');

	const roles = [
		{ value: 'athlete', label: 'Athlet:in', icon: Dumbbell },
		{ value: 'coach', label: 'Coach', icon: Megaphone }
	] as const;
</script>

<svelte:head><title>Registrieren · Speed Planner</title></svelte:head>

<h1 class="mb-1 text-2xl font-extrabold">Konto erstellen</h1>
<p class="mb-6 text-sm text-muted">Dauert nur eine Minute.</p>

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

	<fieldset>
		<legend class="label">Ich bin …</legend>
		<div class="grid grid-cols-2 gap-2">
			{#each roles as r (r.value)}
				{@const Icon = r.icon}
				<label
					class="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border font-semibold transition has-checked:border-accent has-checked:bg-accent/15 has-checked:text-accent {role !==
					r.value
						? 'border-border bg-surface-2 text-muted'
						: ''}"
				>
					<input class="sr-only" type="radio" name="role" value={r.value} bind:group={role} />
					<Icon class="size-5" />
					{r.label}
				</label>
			{/each}
		</div>
		<p class="mt-1 text-xs text-muted">Kannst du später im Profil ändern.</p>
	</fieldset>

	<div>
		<span class="label">Deine ID</span>
		<div class="flex items-stretch gap-2">
			<input
				class="input flex-1"
				name="name"
				placeholder="Name"
				aria-label="Name"
				autocomplete="nickname"
				minlength={NAME_MIN}
				maxlength={NAME_MAX}
				required
				bind:value={name}
			/>
			<span class="grid place-items-center text-xl font-bold text-muted">#</span>
			<input
				class="input w-24 uppercase"
				name="tag"
				placeholder="Tag"
				aria-label="Tag"
				autocomplete="off"
				autocapitalize="characters"
				minlength={TAG_MIN}
				maxlength={TAG_MAX}
				pattern="[A-Za-z0-9]+"
				required
				bind:value={tag}
			/>
		</div>
		<p class="mt-1 text-xs text-muted">
			Name {NAME_MIN}–{NAME_MAX} Zeichen, Tag {TAG_MIN}–{TAG_MAX} Buchstaben/Zahlen. Coaches finden dich
			über diese ID{#if name && tag}: <strong class="text-text">{name}#{tag}</strong>{/if}.
		</p>
	</div>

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
			autocomplete="new-password"
			minlength="8"
			required
		/>
		<p class="mt-1 text-xs text-muted">Mindestens 8 Zeichen.</p>
	</div>

	<button class="btn-primary mt-2" disabled={loading}>
		{loading ? 'Wird erstellt …' : 'Registrieren'}
	</button>
</form>

<p class="mt-6 text-center text-sm text-muted">
	Schon ein Konto?
	<a class="font-semibold text-accent" href="/login{page.url.search}">Anmelden</a>
</p>
