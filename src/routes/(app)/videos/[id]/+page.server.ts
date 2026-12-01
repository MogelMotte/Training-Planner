import { error, fail, redirect } from '@sveltejs/kit';
import { eventStyle } from '#lib/categories.ts';
import { formatMs } from '#lib/runs.ts';
import { db, videos } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { field } from '#lib/server/form.ts';
import { requireUser } from '#lib/server/guard.ts';
import { listEventParts } from '#lib/server/repo/parts.ts';
import { listEventRuns } from '#lib/server/repo/runs.ts';
import { partLabel } from '#lib/parts.ts';
import {
	canManageVideo,
	canViewVideo,
	deleteVideo,
	getVideo,
	linkVideo
} from '#lib/server/repo/videos.ts';
import { partInfo, runInfo, runLabel, videoFileName } from '#lib/video/labels.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const user = requireUser(locals, url);
	const database = db();
	const v = await getVideo(database, params.id);
	if (!v || v.status !== 'ready' || !(await canViewVideo(database, user, v)))
		error(404, 'Video nicht gefunden.');
	const canManage = await canManageVideo(database, user, v);
	const runs = (await listEventRuns(database, v.event_id)).filter(
		(r) => r.athlete_id === v.athlete_id
	);
	const isWall = v.event_category === 'wand';
	const parts = isWall
		? (await listEventParts(database, v.event_id)).filter((p) => p.athlete_id === v.athlete_id)
		: [];
	const label = (r: (typeof runs)[number]) =>
		`Run ${r.number} · ${r.status === 'valid' ? formatMs(r.time_ms) : r.status === 'fall' ? 'Fall' : 'Fehlstart'}`;
	return {
		video: {
			id: v.id,
			athlete: `${v.athlete_name}#${v.athlete_tag}`,
			event_id: v.event_id,
			event_date: v.event_date,
			event_label:
				v.event_title || eventStyle({ type: v.event_type, category: v.event_category }).label,
			width: v.width,
			height: v.height,
			fps: v.fps,
			duration_ms: v.duration_ms,
			size_bytes: v.size_bytes,
			thumb: !!v.thumb_key,
			run_id: v.run_id,
			run_label: runLabel(v.run_number, v.run_status, v.run_time_ms),
			run: runInfo(v),
			part: partInfo(v),
			/** aktuelle Verknüpfung als „run:…“, „part:…“ oder leer */
			link: v.run_id ? `run:${v.run_id}` : v.part_id ? `part:${v.part_id}` : '',
			file_name: videoFileName(v)
		},
		runs: runs.map((r) => ({ id: r.id, label: label(r) })),
		parts: parts.map((p) => ({
			id: p.id,
			label: partLabel(p.number, p.section, p.time_ms) ?? `Part ${p.number}`
		})),
		isWall,
		canManage
	};
};

export const actions: Actions = {
	link: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const link = field(await request.formData(), 'link');
		try {
			await linkVideo(db(), user, params.id, link);
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		return { linked: true };
	},
	delete: async ({ locals, params }) => {
		const user = requireUser(locals);
		let eventId: string;
		try {
			eventId = (await deleteVideo(db(), videos(), user, params.id)).event_id;
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, `/einheit/${eventId}?reiter=videos`);
	}
};
