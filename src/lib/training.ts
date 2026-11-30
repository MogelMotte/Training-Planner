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
