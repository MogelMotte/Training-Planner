import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies }) => {
	const value = (await request.text()) === 'light' ? 'light' : 'dark';
	cookies.set('theme', value, {
		path: '/',
		httpOnly: false,
		sameSite: 'lax',
		maxAge: 60 * 60 * 24 * 365
	});
	return new Response(null, { status: 204 });
};
