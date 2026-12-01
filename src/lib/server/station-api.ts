import { json } from '@sveltejs/kit';
import { db } from './env.ts';
import { userMessage } from './errors.ts';
import { authenticateStation, type Station } from './repo/stations.ts';

/**
 * Rahmen für die API der Kamera-Station: Anmeldung mit Stations-Schlüssel (Header `x-station`)
 * statt Nutzer-Login. Die Station darf damit nur ihre eigenen Endpunkte nutzen.
 */
export async function stationApi<T>(request: Request, fn: (station: Station) => Promise<T>) {
	try {
		const station = await authenticateStation(db(), request.headers.get('x-station'));
		const result = await fn(station);
		return result instanceof Response ? result : json(result ?? { ok: true });
	} catch (err) {
		const message = userMessage(err);
		if (message) {
			const status = (err as { status?: number }).status ?? 400;
			return json({ message }, { status });
		}
		throw err;
	}
}
