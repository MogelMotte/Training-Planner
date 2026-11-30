import { isISODate } from '#lib/dates.ts';
import { eventStyle } from '#lib/categories.ts';
import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { listVisibleVideos } from '#lib/server/repo/videos.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const p = url.searchParams;
	const from = isISODate(p.get('von') ?? '') ? p.get('von') : null;
	const to = isISODate(p.get('bis') ?? '') ? p.get('bis') : null;
	const athleteId = p.get('athlet') || null;

	// Athlet:innen-Auswahl: alle, von denen ich Videos sehen darf
	const all = await listVisibleVideos(database, user, { limit: 1000 });
	const athletes = new Map<string, string>();
	for (const v of all) athletes.set(v.athlete_id, `${v.athlete_name}#${v.athlete_tag}`);

	const list =
		athleteId || from || to
			? await listVisibleVideos(database, user, { athleteId, from, to })
			: all.slice(0, 200);
	return {
		filters: { athleteId, from, to },
		athletes: [...athletes]
			.map(([id, label]) => ({ id, label }))
			.sort((a, b) => a.label.localeCompare(b.label, 'de')),
		videos: list.map((v) => ({
			id: v.id,
			athlete_name: v.athlete_name,
			thumb_key: v.thumb_key,
			duration_ms: v.duration_ms,
			event_date: v.event_date,
			event_label:
				v.event_title || eventStyle({ type: v.event_type, category: v.event_category }).label,
			run_label: v.run_id ? 'Run' : null
		}))
	};
};
