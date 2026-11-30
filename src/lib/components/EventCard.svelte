<script lang="ts">
	import { MapPin, Users } from '@lucide/svelte';
	import { eventTime, type CalendarEvent } from '#lib/calendar.ts';
	import { eventStyle } from '#lib/categories.ts';
	import { labelDayMonth } from '#lib/dates.ts';

	let {
		event,
		compact = false,
		highlightId
	}: { event: CalendarEvent; compact?: boolean; highlightId?: string } = $props();

	const style = $derived(eventStyle(event));
	const color = $derived(style.color);
	const Icon = $derived(style.icon);
	const isAbsence = $derived(event.type === 'absence');
	const time = $derived(
		event.end_date !== event.date
			? `${labelDayMonth(event.date)} – ${labelDayMonth(event.end_date)}`
			: eventTime(event)
	);
	const label = $derived(
		isAbsence
			? `${style.label}: ${event.athletes.map((a) => a.name).join(', ')}`
			: event.title || style.label
	);
	const who = $derived(
		event.all
			? 'Alle'
			: event.athletes.length > 3
				? `${event.athletes
						.slice(0, 2)
						.map((a) => a.name)
						.join(', ')} +${event.athletes.length - 2}`
				: event.athletes.map((a) => a.name).join(', ')
	);
	const isMine = $derived(
		!!highlightId && (event.all || event.athletes.some((a) => a.id === highlightId))
	);
</script>

<a
	href="/einheit/{event.id}"
	style={isAbsence
		? `background-image: repeating-linear-gradient(135deg, color-mix(in srgb, ${color} 16%, transparent) 0 8px, transparent 8px 16px); border-color: color-mix(in srgb, ${color} 55%, transparent)`
		: ''}
	class="group relative flex gap-3 overflow-hidden rounded-xl border border-border bg-surface pr-3 transition hover:border-muted active:scale-[0.99] {compact
		? 'py-2 pl-3'
		: 'py-3 pl-4'}"
>
	<span class="absolute inset-y-0 left-0 w-1.5" style="background-color: {color}"></span>
	<div class="min-w-0 flex-1">
		<div class="flex items-center gap-2">
			{#if Icon}<Icon class="size-4 shrink-0" style="color: {color}" />{/if}
			<p class="truncate font-semibold">{label}</p>
			{#if isMine}<span class="size-2 shrink-0 rounded-full bg-accent" title="Für dich"></span>{/if}
		</div>
		<p class="time mt-0.5 text-sm text-muted">{time}</p>
		{#if isAbsence && event.title}<p class="truncate text-xs text-muted">{event.title}</p>{/if}
		{#if !compact && !isAbsence}
			<div class="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted">
				{#if event.location}
					<span class="flex items-center gap-1"><MapPin class="size-3.5" />{event.location}</span>
				{/if}
				{#if who}
					<span class="flex min-w-0 items-center gap-1">
						<Users class="size-3.5 shrink-0" /><span class="truncate">{who}</span>
					</span>
				{/if}
				{#if event.group_name}<span>{event.group_name}</span>{/if}
			</div>
		{/if}
	</div>
</a>
