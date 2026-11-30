import { CalendarDays, Timer, Video, NotebookPen, User } from '@lucide/svelte';

export const navItems = [
	{ href: '/kalender', label: 'Kalender', icon: CalendarDays },
	{ href: '/runs', label: 'Runs', icon: Timer },
	{ href: '/videos', label: 'Videos', icon: Video },
	{ href: '/notizen', label: 'Notizen', icon: NotebookPen },
	{ href: '/profil', label: 'Profil', icon: User }
] as const;
