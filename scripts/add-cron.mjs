/**
 * Nach dem Build: dem von SvelteKit erzeugten Worker einen stündlichen Cron hinzufügen
 * (Aufräumen der Kamera-Station). Der Adapter überschreibt `main` bei jedem Build, darum
 * wird hier die erzeugte Datei umbenannt und durch einen kleinen Einstieg ersetzt.
 */
import fs from 'node:fs';

const dir = '.svelte-kit/cloudflare';
const app = `${dir}/_app_worker.js`;
fs.renameSync(`${dir}/_worker.js`, app);
fs.writeFileSync(
	`${dir}/_worker.js`,
	`import app from './_app_worker.js';
export default {
	fetch: app.fetch,
	async scheduled(_controller, env, ctx) {
		const request = new Request('https://intern.local/api/intern/aufraeumen', {
			method: 'POST',
			headers: { origin: 'https://intern.local' }
		});
		ctx.waitUntil(app.fetch(request, env, ctx));
	}
};
`
);
console.log('Cron-Einstieg hinzugefügt.');
