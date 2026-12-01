import { error } from '@sveltejs/kit';
import { eventStyle } from '#lib/categories.ts';
import { labelShortDate } from '#lib/dates.ts';
import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { canViewVideo, getVideo } from '#lib/server/repo/videos.ts';
import { partLabel } from '#lib/parts.ts';
import { runLabelLong } from '#lib/video/labels.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const user = requireUser(locals, url);
	const database = db();
	const v = await getVideo(database, params.id);
	if (!v || v.status !== 'ready' || !(await canViewVideo(database, user, v)))
		error(404, 'Video nicht gefunden.');
	const label =
		v.event_title || eventStyle({ type: v.event_type, category: v.event_category }).label;
	const run =
		runLabelLong(v.run_number, v.run_status, v.run_time_ms, v.run_reaction_ms, v.run_assist_kg) ??
		partLabel(v.part_number, v.part_section, v.part_time_ms);
	return {
		video: {
			id: v.id,
			title: v.athlete_name,
			thumb: !!v.thumb_key,
			subtitle: [labelShortDate(v.event_date), label, run].filter(Boolean).join(' · ')
		}
	};
};
