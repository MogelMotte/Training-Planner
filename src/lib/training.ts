/** Formularwerte einer Trainingseinheit (geteilt zwischen Client und Server). */
export interface ExerciseRow {
	exerciseId: string;
	sets: number | null;
	reps: string | null;
	restSeconds: number | null;
	weightKg: number | null;
}

export interface TrainingValues {
	groupId: string | null;
	category: string;
	title: string;
	location: string;
	date: string;
	startTime: string;
	endTime: string;
	plan: string;
	allAthletes: boolean;
	athleteIds: string[];
	exercises: ExerciseRow[];
}

/** 90 → „1:30 min“, 45 → „45 s“ */
export function formatRest(seconds: number | null): string {
	if (seconds === null) return '–';
	if (seconds < 60) return `${seconds} s`;
	const m = Math.floor(seconds / 60);
	const s = seconds % 60;
	return `${m}:${String(s).padStart(2, '0')} min`;
}

/** Formularwerte für Termin, Klausur, Wettkampf, Trainingslager, Verletzt/Krank. */
export interface EntryValues {
	groupId: string | null;
	title: string;
	location: string;
	date: string;
	endDate: string;
	startTime: string;
	endTime: string;
	note: string;
	allAthletes: boolean;
	athleteIds: string[];
	isPrivate: boolean;
	absenceKind: string;
}

/** Formularwerte einer Trainingsphase. */
export interface PhaseValues {
	groupId: string | null;
	type: string;
	startDate: string;
	endDate: string;
	allAthletes: boolean;
	athleteIds: string[];
	note: string;
}
