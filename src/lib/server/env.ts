/**
 * Zugriff auf die Cloudflare-Bindings (D1-Datenbank, R2-Bucket).
 * Ab SvelteKit 3 kommen sie über `cloudflare:workers` – auch lokal im Dev-Server.
 */
import { env } from 'cloudflare:workers';

export const db = (): D1Database => env.DB;
export const videos = (): R2Bucket => env.VIDEOS;
