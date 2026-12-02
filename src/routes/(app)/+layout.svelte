<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { Users } from '@lucide/svelte';
	import { navItems } from '#lib/nav.ts';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const sideItems = $derived(
		data.user.role === 'coach'
			? [...navItems, { href: '/team', label: 'Team', icon: Users }]
			: [...navItems]
	);
	const badgeFor = (href: string) =>
		href === '/profil' ? data.badge : href === '/auto-record' ? data.recordings : 0;

	// Automatisch aktualisieren: Daten der offenen Seite regelmäßig im Hintergrund neu laden
	// (neue Einladungen, Trainings, Aufnahmen …) und sofort, wenn man zur App zurückkehrt.
	// Pausiert, solange man tippt, ein Video läuft oder ein Formular zum Anlegen/Bearbeiten offen ist.
	const REFRESH_MS = 15_000;
	onMount(() => {
		let running = false;
		let last = Date.now();
		const busy = () => {
			const el = document.activeElement;
			if (el && el.matches('input, textarea, select, [contenteditable="true"]')) return true;
			if ([...document.querySelectorAll('video')].some((v) => !v.paused)) return true;
			if (document.querySelector('[data-pause-refresh]')) return true;
			const path = page.url.pathname;
			// Formular-Seiten und Videoanalyse nicht unter den Fingern neu laden
			if (/\/(neu|bearbeiten)(\/|$)/.test(path) || /^\/videos\/(?!aufnahmen)[^/]+/.test(path))
				return true;
			return !!navigating.to;
		};
		const refresh = async (force = false) => {
			if (running || document.hidden || !navigator.onLine) return;
			if (!force && busy()) return;
			running = true;
			try {
				await invalidateAll();
			} catch {
				// offline o. Ä. – beim nächsten Mal
			} finally {
				last = Date.now();
				running = false;
			}
		};
		const timer = setInterval(() => {
			if (Date.now() - last >= REFRESH_MS) void refresh();
		}, 5000);
		// zurück in der App (anderer Tab, App aus dem Hintergrund, wieder online)
		const onVisible = () => {
			if (!document.hidden && Date.now() - last > 3000) void refresh();
		};
		document.addEventListener('visibilitychange', onVisible);
		window.addEventListener('focus', onVisible);
		window.addEventListener('online', onVisible);
		return () => {
			clearInterval(timer);
			document.removeEventListener('visibilitychange', onVisible);
			window.removeEventListener('focus', onVisible);
			window.removeEventListener('online', onVisible);
		};
	});

	const isActive = (href: string) =>
		page.url.pathname === href ||
		page.url.pathname.startsWith(href + '/') ||
		// Beitreten an der Kamera-Station gehört zu Auto-Record
		(href === '/auto-record' && page.url.pathname.startsWith('/station/'));
</script>

<div class="flex min-h-dvh">
	<!-- Seitenleiste ab Tablet/Laptop -->
	<aside
		class="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border bg-surface px-3 py-5 md:flex"
	>
		<a href="/kalender" class="mb-6 flex items-center gap-2 px-3">
			<img src="/favicon.svg" alt="" class="size-8" />
			<span class="text-lg font-extrabold tracking-tight">Speed Planner</span>
		</a>
		<nav class="flex flex-col gap-1">
			{#each sideItems as item (item.href)}
				{@const Icon = item.icon}
				<a
					href={item.href}
					class="relative flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium transition {isActive(
						item.href
					)
						? 'bg-accent/15 text-accent'
						: 'text-muted hover:bg-surface-2 hover:text-text'}"
					aria-current={isActive(item.href) ? 'page' : undefined}
				>
					<Icon class="size-5" />
					{item.label}
					{#if badgeFor(item.href)}
						<span
							class="ml-auto rounded-full bg-accent px-2 py-0.5 text-xs font-bold text-accent-contrast"
						>
							{badgeFor(item.href)}
						</span>
					{/if}
				</a>
			{/each}
		</nav>
	</aside>

	<main class="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
		{@render children()}
	</main>
</div>

<!-- Untere Tab-Leiste am Handy -->
<nav
	class="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-safe backdrop-blur md:hidden"
	aria-label="Hauptnavigation"
>
	<ul class="grid grid-cols-6">
		{#each navItems as item (item.href)}
			{@const Icon = item.icon}
			<li>
				<a
					href={item.href}
					class="flex h-16 flex-col items-center justify-center gap-1 text-[10px] font-medium whitespace-nowrap transition {isActive(
						item.href
					)
						? 'text-accent'
						: 'text-muted'}"
					aria-current={isActive(item.href) ? 'page' : undefined}
				>
					<span class="relative">
						<Icon class="size-6" strokeWidth={isActive(item.href) ? 2.4 : 1.8} />
						{#if badgeFor(item.href)}
							<span
								class="absolute -top-1.5 -right-2.5 grid min-w-5 place-items-center rounded-full bg-accent px-1 text-[10px] leading-5 font-bold text-accent-contrast"
								aria-label="{badgeFor(item.href)} neu"
							>
								{badgeFor(item.href)}
							</span>
						{/if}
					</span>
					{item.label}
				</a>
			</li>
		{/each}
	</ul>
</nav>
