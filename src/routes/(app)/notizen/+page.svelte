<script lang="ts">
	import { ChevronRight, NotebookPen, UserPlus } from '@lucide/svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import { labelShortDate } from '#lib/dates.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Notizen · Speed Planner</title></svelte:head>

<PageHeader title="Notizen" subtitle="Feedback pro Athlet:in" />

<div class="mx-auto flex max-w-xl flex-col gap-2 px-4 py-4 md:px-8">
	{#if data.athletes.length}
		{#each data.athletes as a (a.id)}
			<a
				href="/notizen/{a.id}"
				class="flex items-center gap-3 card p-4 transition hover:border-muted"
			>
				<span class="grid size-10 place-items-center rounded-xl bg-accent/15 text-accent">
					<NotebookPen class="size-5" />
				</span>
				<span class="min-w-0 flex-1">
					<span class="block truncate font-semibold">
						{a.name}<span class="text-muted">#{a.tag}</span>
					</span>
					<span class="block text-xs text-muted">
						{a.note_count
							? `${a.note_count} Notiz${a.note_count === 1 ? '' : 'en'} · zuletzt ${labelShortDate(a.last_note!)}`
							: 'Noch keine Notizen'}
					</span>
				</span>
				<ChevronRight class="size-5 text-muted" />
			</a>
		{/each}
	{:else}
		<EmptyState
			icon={UserPlus}
			title="Noch keine Athlet:innen"
			text="Sobald Athlet:innen mit dir verbunden sind, kannst du ihnen hier Feedback geben."
		>
			<a href="/team" class="btn-primary">Zum Team</a>
		</EmptyState>
	{/if}
</div>
