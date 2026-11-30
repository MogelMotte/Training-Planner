<script lang="ts">
	/**
	 * Sortierung der Videos: gruppiert (Standard), schnellste/langsamste Zeit zuerst oder
	 * „am nächsten an einer Zeit“ (z. B. 5.300 eingeben → passendste Videos zuerst).
	 */
	import { parseSeconds } from '#lib/runs.ts';
	import type { VideoSort } from '#lib/video/group.ts';

	let {
		sort = $bindable(),
		targetMs = $bindable(),
		groupedLabel = 'Gruppiert'
	}: { sort: VideoSort; targetMs: number | null; groupedLabel?: string } = $props();

	let target = $state('');
	const options: { key: VideoSort; label: string }[] = $derived([
		{ key: 'gruppiert', label: groupedLabel },
		{ key: 'schnell', label: 'Schnellste' },
		{ key: 'langsam', label: 'Langsamste' },
		{ key: 'naehe', label: 'Nähe zu Zeit' }
	]);

	function onTarget(value: string) {
		target = value;
		const ms = parseSeconds(value);
		targetMs = ms !== null && Number.isFinite(ms) ? ms : null;
	}
</script>

<div class="flex flex-col gap-2">
	<div
		class="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5"
		role="radiogroup"
		aria-label="Sortierung"
	>
		{#each options as o (o.key)}
			<button
				type="button"
				role="radio"
				aria-checked={sort === o.key}
				class="min-h-9 shrink-0 rounded-full border px-3 text-sm font-semibold transition {sort ===
				o.key
					? 'border-accent bg-accent/15 text-accent'
					: 'border-border text-muted'}"
				onclick={() => (sort = o.key)}
			>
				{o.label}
			</button>
		{/each}
	</div>
	{#if sort === 'naehe'}
		<label class="flex items-center gap-2 text-sm text-muted">
			Zielzeit
			<input
				class="time input w-32 text-center text-lg font-bold placeholder:text-muted/30!"
				inputmode="decimal"
				placeholder="0.000"
				value={target}
				oninput={(e) => onTarget(e.currentTarget.value)}
				aria-label="Zielzeit in Sekunden"
			/>
			<span class="text-xs">Videos mit der geringsten Abweichung zuerst</span>
		</label>
	{/if}
</div>
