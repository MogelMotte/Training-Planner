<script lang="ts">
	import { CalendarDays } from '@lucide/svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import EmptyState from '#lib/components/EmptyState.svelte';
	import Fab from '#lib/components/Fab.svelte';
</script>

<svelte:head><title>Kalender · Speed Planner</title></svelte:head>

<PageHeader title="Kalender" />

<div class="mx-auto max-w-5xl px-4 py-4 md:px-8">
	<EmptyState
		icon={CalendarDays}
		title="Noch keine Einträge"
		text="Hier erscheinen bald die Trainings, Termine und Phasen deiner Gruppe."
	/>
</div>

<Fab label="Neuer Eintrag" />
