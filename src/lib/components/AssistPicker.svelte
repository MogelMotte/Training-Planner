<script lang="ts">
	/**
	 * „Mit Entlastung“: Schalter + Regler (1–20 kg) mit Schnellwahl.
	 * Schreibt die Formularfelder `assist` ('1'/'0') und `assistKg`.
	 * Die zuletzt eingestellte Entlastung wird gemerkt (nicht jedes Mal neu einstellen).
	 */
	import { ArrowUpFromLine } from '@lucide/svelte';
	import { ASSIST_KEY } from '#lib/assist.ts';
	import { assistColor, MAX_ASSIST_KG, MIN_ASSIST_KG } from '#lib/runs.ts';

	let {
		enabled = $bindable(),
		kg = $bindable(),
		compact = false
	}: { enabled: boolean; kg: number; compact?: boolean } = $props();

	const QUICK = [5, 10, 15, 20];

	// Gewählte Entlastung merken
	$effect(() => {
		if (!enabled) return;
		try {
			localStorage.setItem(ASSIST_KEY, String(kg));
		} catch {
			// privater Modus o. Ä.
		}
	});
	const color = $derived(assistColor(kg));
</script>

<input type="hidden" name="assist" value={enabled ? '1' : '0'} />
<input type="hidden" name="assistKg" value={kg} />

<div
	class="flex flex-col gap-3 rounded-xl border px-3 py-2.5 transition {enabled
		? ''
		: 'border-border'} {compact ? 'bg-surface' : ''}"
	style={enabled
		? `border-color: color-mix(in srgb, ${color} 55%, transparent); background-color: color-mix(in srgb, ${color} 10%, transparent)`
		: ''}
>
	<label class="flex cursor-pointer items-center gap-3">
		<ArrowUpFromLine class="size-5 shrink-0" style={enabled ? `color: ${color}` : ''} />
		<span class="min-w-0 flex-1">
			<span class="block text-sm font-semibold">Mit Entlastung</span>
			{#if !compact}
				<span class="block text-xs text-muted">Zählt nicht für Bestzeit und Tagesbestzeit</span>
			{/if}
		</span>
		{#if enabled}
			<span class="time text-lg font-extrabold" style="color: {color}">{kg} kg</span>
		{/if}
		<span class="relative inline-flex h-7 w-12 shrink-0 items-center">
			<input type="checkbox" class="peer sr-only" bind:checked={enabled} />
			<span
				class="absolute inset-0 rounded-full bg-border transition peer-checked:bg-[var(--c)]"
				style="--c: {color}"
			></span>
			<span
				class="absolute left-1 size-5 rounded-full bg-white shadow transition peer-checked:translate-x-5"
			></span>
		</span>
	</label>

	{#if enabled}
		<input
			type="range"
			min={MIN_ASSIST_KG}
			max={MAX_ASSIST_KG}
			step="1"
			bind:value={kg}
			class="h-8 w-full cursor-pointer"
			style="accent-color: {color}"
			aria-label="Entlastung in kg"
		/>
		<div class="flex gap-1.5">
			{#each QUICK as q (q)}
				<button
					type="button"
					class="time min-h-9 flex-1 rounded-lg border text-sm font-bold transition {kg === q
						? 'text-white'
						: 'border-border text-muted'}"
					style={kg === q ? `background-color: ${assistColor(q)}; border-color: transparent` : ''}
					onclick={() => (kg = q)}
				>
					{q} kg
				</button>
			{/each}
		</div>
	{/if}
</div>
