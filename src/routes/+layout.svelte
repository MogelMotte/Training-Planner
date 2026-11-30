<script lang="ts">
	import './layout.css';
	import AppStatus from '#lib/components/AppStatus.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<AppStatus />

{@render children()}
