/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
/**
 * Service Worker: macht die App installierbar und schnell.
 * - App-Dateien (JS/CSS/Icons) werden beim Installieren zwischengespeichert.
 * - Seiten werden immer frisch vom Server geladen; ohne Internet erscheint eine Offline-Seite.
 * - API, Videos und Formulare werden nie zwischengespeichert (immer aktuelle Daten, keine Rechte-Lecks).
 */
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { self } from '$app/service-worker';

const CACHE = `speed-planner-${version}`;
const OFFLINE_URL = '/offline.html';
// ohne Duplikate – cache.addAll() bricht sonst ab
const PRECACHE = [
	...new Set(
		[
			...immutable.map((f) => f.path),
			...assets.map((f) => f.path).filter((p) => !p.endsWith('.mp4') && !p.endsWith('.html'))
		].map((p) => (p.startsWith('/') ? p : `/${p}`))
	)
];

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(CACHE);
			await cache.addAll(PRECACHE);
			// Offline-Seite als „saubere“ Antwort speichern: Cloudflare leitet *.html um, und
			// umgeleitete Antworten dürfen nicht für Seitenaufrufe verwendet werden.
			const res = await fetch(OFFLINE_URL);
			await cache.put(
				OFFLINE_URL,
				new Response(await res.text(), { headers: { 'content-type': 'text/html; charset=utf-8' } })
			);
			await self.skipWaiting();
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
			await self.clients.claim();
		})()
	);
});

self.addEventListener('fetch', (event) => {
	const request = event.request;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (url.pathname.startsWith('/api/')) return;

	// Statische App-Dateien: aus dem Cache (sie ändern sich nie unter derselben Adresse)
	if (PRECACHE.includes(url.pathname)) {
		event.respondWith((async () => (await caches.match(request)) ?? fetch(request))());
		return;
	}

	// Seitenaufrufe: immer vom Server, ohne Netz die Offline-Seite
	if (request.mode === 'navigate') {
		event.respondWith(
			(async () => {
				try {
					return await fetch(request);
				} catch {
					return (await caches.match(OFFLINE_URL)) ?? new Response('Offline', { status: 503 });
				}
			})()
		);
	}
});
