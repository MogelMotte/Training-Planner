/** Datei aus R2 ausliefern – mit Range-Requests (Vorspulen im Video). */
export async function streamR2(
	bucket: R2Bucket,
	key: string,
	request: Request,
	opts: { contentType: string; downloadName?: string; maxAge?: number }
) {
	const range = request.headers.get('range');
	const obj = await bucket.get(key, range ? { range: request.headers } : undefined);
	if (!obj) return null;
	const headers = new Headers({
		'content-type': opts.contentType,
		'accept-ranges': 'bytes',
		'cache-control': `private, max-age=${opts.maxAge ?? 3600}`,
		etag: obj.httpEtag
	});
	if (opts.downloadName)
		headers.set(
			'content-disposition',
			`attachment; filename="${opts.downloadName}"; filename*=UTF-8''${encodeURIComponent(opts.downloadName)}`
		);
	const size = obj.size;
	const r = obj.range as { offset?: number; length?: number; suffix?: number } | undefined;
	if (range && r) {
		const offset = r.suffix !== undefined ? size - r.suffix : (r.offset ?? 0);
		const length = r.suffix !== undefined ? r.suffix : (r.length ?? size - offset);
		headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${size}`);
		headers.set('content-length', String(length));
		return new Response(obj.body, { status: 206, headers });
	}
	headers.set('content-length', String(size));
	return new Response(obj.body, { status: 200, headers });
}
