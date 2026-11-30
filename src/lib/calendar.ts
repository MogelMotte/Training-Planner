import type { Category } from './categories.ts';

/** Ein Eintrag, wie ihn der Kalender anzeigt. */
export interface CalendarEvent {
	id: string;
	type: string;
	category: Category | null;
	title: string | null;
	location: string | null;
	date: string;
	end_date: string;
	start_time: string | null;
	end_time: string | null;
	group_name: string | null;
	all: boolean;
	athletes: { id: string; name: string }[];
	absence_kind?: string | null;
	visibility?: string;
}

/** Eine Trainingsphase, wie sie der Kalender anzeigt. */
export interface CalendarPhase {
	id: string;
	type: string;
	start_date: string;
	end_date: string;
	group_name: string | null;
	all: boolean;
	athletes: { id: string; name: string }[];
}

export const eventTime = (e: Pick<CalendarEvent, 'start_time' | 'end_time'>) =>
	e.start_time ? (e.end_time ? `${e.start_time}–${e.end_time}` : e.start_time) : 'ganztägig';
