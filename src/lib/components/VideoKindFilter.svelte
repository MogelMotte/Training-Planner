<script lang="ts">
	/** Filter für Videos: Alle / Runs / Parts – bei Parts zusätzlich Start, Mitte, Oben. */
	import { SECTION_KEYS, SECTIONS } from '#lib/parts.ts';
	import type { VideoKind } from '#lib/video/group.ts';

	let { kind = $bindable(), section = $bindable() }: { kind: VideoKind; section: string | null } =
		$props();

	const KINDS: { key: VideoKind; label: string }[] = [
		{ key: 'alle', label: 'Alle' },
		{ key: 'runs', label: 'Runs' },
		{ key: 'parts', label: 'Parts' }
	];
</script>

<div class="flex flex-wrap items-center gap-2">
	<div class="flex gap-1 rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Art">
		{#each KINDS as k (k.key)}
			<button
				type="button"
				role="radio"
				aria-checked={kind === k.key}
				class="rounded-lg px-3 py-1.5 text-sm font-semibold transition {kind === k.key
					? 'bg-surface text-text shadow'
					: 'text-muted'}"
				onclick={() => {
					kind = k.key;
					if (k.key !== 'parts') section = null;
				}}
			>
				{k.label}
			</button>
		{/each}
	</div>
	{#if kind === 'parts'}
		<div class="flex gap-1.5" role="radiogroup" aria-label="Bereich">
			{#each SECTION_KEYS as key (key)}
				{@const s = SECTIONS[key]}
				<button
					type="button"
					role="radio"
					aria-checked={section === key}
					class="min-h-9 rounded-full border px-3 text-sm font-semibold transition {section === key
						? 'text-white'
						: 'border-border text-muted'}"
					style={section === key ? `background-color: ${s.color}; border-color: ${s.color}` : ''}
					onclick={() => (section = section === key ? null : key)}
				>
					{s.label}
				</button>
			{/each}
		</div>
	{/if}
</div>
