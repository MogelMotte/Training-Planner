<script lang="ts">
	import { page } from '$app/state';
	import { navItems } from '#lib/nav.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const isActive = (href: string) =>
		page.url.pathname === href || page.url.pathname.startsWith(href + '/');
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
			{#each navItems as item (item.href)}
				{@const Icon = item.icon}
				<a
					href={item.href}
					class="flex min-h-11 items-center gap-3 rounded-xl px-3 font-medium transition {isActive(
						item.href
					)
						? 'bg-accent/15 text-accent'
						: 'text-muted hover:bg-surface-2 hover:text-text'}"
					aria-current={isActive(item.href) ? 'page' : undefined}
				>
					<Icon class="size-5" />
					{item.label}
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
	<ul class="grid grid-cols-5">
		{#each navItems as item (item.href)}
			{@const Icon = item.icon}
			<li>
				<a
					href={item.href}
					class="flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition {isActive(
						item.href
					)
						? 'text-accent'
						: 'text-muted'}"
					aria-current={isActive(item.href) ? 'page' : undefined}
				>
					<Icon class="size-6" strokeWidth={isActive(item.href) ? 2.4 : 1.8} />
					{item.label}
				</a>
			</li>
		{/each}
	</ul>
</nav>
