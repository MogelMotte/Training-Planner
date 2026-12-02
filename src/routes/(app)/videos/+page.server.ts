import { eventStyle } from '#lib/categories.ts';
import { isISODate } from '#lib/dates.ts';
import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { countOpenRecordings, myConnections } from '#lib/server/repo/stations.ts';
import { listConnectedAthletes, listMyGroups } from '#lib/server/repo/team.ts';
import { listVisibleVideos } from '#lib/server/repo/videos.ts';
import { runLabelLong } from '#lib/video/labels.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const p = url.searchParams;
	const from = isISODate(p.get('von') ?? '') ? p.get('von') : null;
	const to = isISODate(p.get('bis') ?? '') ? p.get('bis') : null;
	const athleteId = p.get('athlet') || null;
	const groupBy = p.get('gruppe') === 'athlet' ? 'athlet' : 'training';

	// Athlet:innen-Auswahl: alle, von denen ich Videos sehen darf
	const all = await listVisibleVideos(database, user, { limit: 1000 });
	const athletes = new Map<string, string>();
	for (const v of all) athletes.set(v.athlete_id, `${v.athlete_name}#${v.athlete_tag}`);

	const list =
		athleteId || from || to
			? await listVisibleVideos(database, user, { athleteId, from, to })
			: all.slice(0, 300);
	const isCoach = user.role === 'coach';
	const [openRecordings, connections, myAthletes, groups] = await Promise.all([
		countOpenRecordings(database, user),
		myConnections(database, user),
		isCoach ? listConnectedAthletes(database, user.id) : Promise.resolve([]),
		isCoach ? listMyGroups(database, user.id) : Promise.resolve([])
	]);
	// Löschen dürfen (wie beim Server): wer hochgeladen hat, die Person im Video, ihre Coaches
	// und die Coaches der Gruppe, zu deren Training das Video gehört
	const coached = new Set(myAthletes.map((a) => a.id));
	const coachedGroups = new Set(groups.filter((g) => g.my_role === 'coach').map((g) => g.id));
	const canDelete = (v: {
		uploaded_by: string;
		athlete_id: string;
		event_group_id: string | null;
	}) =>
		v.uploaded_by === user.id ||
		v.athlete_id === user.id ||
		coached.has(v.athlete_id) ||
		(!!v.event_group_id && coachedGroups.has(v.event_group_id));
	return {
		openRecordings,
		stationConnected: connections.length > 0,
		filters: { athleteId, from, to, groupBy },
		athletes: [...athletes]
			.map(([id, label]) => ({ id, label }))
			.sort((a, b) => a.label.localeCompare(b.label, 'de')),
		videos: list.map((v) => ({
			id: v.id,
			athlete_id: v.athlete_id,
			athlete_name: v.athlete_name,
			has_thumb: !!v.thumb_key,
			duration_ms: v.duration_ms,
			created_at: v.created_at,
			event_id: v.event_id,
			event_date: v.event_date,
			event_start_time: v.event_start_time,
			event_label:
				v.event_title || eventStyle({ type: v.event_type, category: v.event_category }).label,
			run_number: v.run_number,
			run_status: v.run_status,
			run_time_ms: v.run_time_ms,
			run_reaction_ms: v.run_reaction_ms,
			run_assist_kg: v.run_assist_kg,
			run_label: runLabelLong(
				v.run_number,
				v.run_status,
				v.run_time_ms,
				v.run_reaction_ms,
				v.run_assist_kg
			),
			part_id: v.part_id,
			part_number: v.part_number,
			part_section: v.part_section,
			part_time_ms: v.part_time_ms,
			is_mine: v.athlete_id === user.id,
			can_delete: canDelete(v)
		}))
	};
};
