<script lang="ts">
	import PullToRefresh from '#lib/components/PullToRefresh.svelte';
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { Camera, ChevronRight, Clapperboard, QrCode, Smartphone } from '@lucide/svelte';
	import FormError from '#lib/components/FormError.svelte';
	import PageHeader from '#lib/components/PageHeader.svelte';
	import QrScanner from '#lib/components/QrScanner.svelte';
	import StationRemote from '#lib/components/StationRemote.svelte';
	import { TIME_ZONE } from '#lib/format.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let scanning = $state(false);
	let scanError = $state<string | null>(null);
	// Erst im Browser bekannt (Bluetooth gibt es z. B. nicht in Safari auf iPhone/iPad)
	let canBeStation = $state<boolean | null>(null);
	let apple = $state(false);
	onMount(() => {
		canBeStation = 'bluetooth' in navigator;
		apple =
			/iPad|iPhone|iPod/.test(navigator.userAgent) ||
			(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
	});

	const clock = new Intl.DateTimeFormat('de-CH', {
		timeZone: TIME_ZONE,
		hour: '2-digit',
		minute: '2-digit'
	});

	function onScan(text: string) {
		scanning = false;
		let url: URL | null;
		try {
			url = new URL(text, page.url.origin);
		} catch {
			url = null;
		}
		// nur Beitritts-Links dieser App öffnen
		if (url?.origin === page.url.origin && url.pathname === '/station/beitreten') {
			scanError = null;
			void goto(url.pathname + url.search);
		} else scanError = 'Das ist kein QR-Code einer Kamera-Station.';
	}
</script>

<svelte:head><title>Auto-Record · Speed Planner</title></svelte:head>

<PageHeader title="Auto-Record" subtitle="Rennen automatisch filmen" />

{#if scanning}
	<QrScanner onResult={onScan} onClose={() => (scanning = false)} />
{/if}

<PullToRefresh onRefresh={() => invalidateAll()}>
	<div class="mx-auto flex max-w-xl flex-col gap-4 px-4 py-4 md:px-8">
		<!-- Hauptaktion: QR-Code scannen (geht auf allen Geräten) -->
		<button
			type="button"
			class="flex flex-col items-center gap-3 rounded-3xl bg-accent p-6 text-center text-accent-contrast shadow-lg transition active:scale-[0.98]"
			onclick={() => (scanning = true)}
		>
			<span class="grid size-16 place-items-center rounded-2xl bg-black/15">
				<QrCode class="size-9" />
			</span>
			<span class="text-xl font-extrabold">QR-Code scannen</span>
			<span class="text-sm opacity-90">
				An der Kamera-Station verbinden – deine Rennen werden dann automatisch gefilmt.
			</span>
		</button>
		<FormError message={scanError} />
		<p class="-mt-2 text-center text-xs text-muted">
			Klappt der Scanner nicht? Einfach mit der normalen Kamera-App scannen.
		</p>

		<!-- Aufnahmen und Verbindungen -->
		<a href="/videos/aufnahmen" class="flex items-center gap-3 card p-4">
			<span class="grid size-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
				<Clapperboard class="size-5" />
			</span>
			<span class="min-w-0 flex-1">
				<span class="block font-semibold">
					{data.openRecordings
						? `${data.openRecordings} Aufnahme${data.openRecordings === 1 ? '' : 'n'} zum Zuordnen`
						: 'Aufnahmen'}
				</span>
				<span class="block truncate text-xs text-muted">
					{#if data.connections.length}
						Verbunden bis {clock.format(Math.max(...data.connections.map((c) => c.expires_at)))}
					{:else}
						Gerade nicht verbunden
					{/if}
				</span>
			</span>
			{#if data.connections.length}
				<span class="size-2.5 animate-pulse rounded-full bg-success"></span>
			{/if}
			<ChevronRight class="size-5 text-muted" />
		</a>

		<!-- Fernsteuerung der verbundenen Station(en) -->
		{#if data.connections.length}
			<StationRemote />
		{/if}

		<!-- Dieses Gerät als Station -->
		<section class="flex flex-col gap-3 card p-4">
			<h2 class="flex items-center gap-2 font-bold">
				<Camera class="size-5 text-accent" /> Dieses Gerät als Kamera-Station
			</h2>
			<p class="text-sm text-muted">
				Das Gerät filmt die Wand und verbindet sich per Bluetooth mit der Zeitmessung. Start und
				Stopp passieren automatisch.
			</p>
			{#if canBeStation === null}
				<!-- prüft noch -->
			{:else if canBeStation}
				<a href="/camera-station" class="btn-primary text-center">Kamera-Station starten</a>
			{:else}
				<div class="flex items-start gap-3 rounded-xl bg-surface-2 p-3 text-sm">
					<Smartphone class="mt-0.5 size-5 shrink-0 text-muted" />
					<div class="flex flex-col gap-1">
						{#if apple}
							<p class="font-semibold">Auf iPhone/iPad geht das in Safari leider nicht.</p>
							<p class="text-muted">
								Apple erlaubt im Browser kein Bluetooth. Nimm als Station ein Android-Handy mit
								Chrome – oder öffne die Station auf dem iPad in der kostenlosen App
								<strong class="text-text">„Bluefy“</strong> (Web-Browser mit Bluetooth).
							</p>
						{:else}
							<p class="font-semibold">Dieser Browser kann kein Bluetooth.</p>
							<p class="text-muted">Nimm Chrome oder Edge (Android, Windows, Mac).</p>
						{/if}
						<p class="text-muted">Zum Mitmachen reicht trotzdem: QR-Code scannen.</p>
					</div>
				</div>
				<a href="/camera-station" class="text-center text-xs text-muted underline">
					Station trotzdem öffnen
				</a>
			{/if}
		</section>
	</div>
</PullToRefresh>
