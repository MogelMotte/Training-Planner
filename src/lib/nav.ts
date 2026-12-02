import {
	CalendarDays,
	ClipboardList,
	Timer,
	Video,
	NotebookPen,
	ScanQrCode,
	User
} from '@lucide/svelte';

export const navItems = [
	{ href: '/kalender', label: 'Kalender', icon: CalendarDays },
	{ href: '/planung', label: 'Planung', icon: ClipboardList },
	{ href: '/runs', label: 'Runs', icon: Timer },
	{ href: '/auto-record', label: 'Auto-Record', icon: ScanQrCode },
	{ href: '/videos', label: 'Videos', icon: Video },
	{ href: '/notizen', label: 'Notizen', icon: NotebookPen },
	{ href: '/profil', label: 'Profil', icon: User }
] as const;
