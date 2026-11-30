# Speed Planner – Speedkletter-Trainingsplaner

Web-App (PWA) zum Planen von Speedkletter-Training zwischen Coaches und Athleten.

**Technik:** SvelteKit 3 · TypeScript · Tailwind CSS 4 · Cloudflare Workers · D1 (Datenbank) · R2 (Videos)

## Lokal starten

Voraussetzung: [Node.js](https://nodejs.org) ab Version 22.

```bash
npm install
npm run dev        # Entwicklungsserver auf http://localhost:5173
```

Lokal brauchst du **kein** Cloudflare-Konto: Datenbank und Video-Speicher werden automatisch
simuliert (Daten liegen im Ordner `.wrangler/`, der nicht ins Repo kommt).

Weitere Befehle:

| Befehl            | Zweck                                                           |
| ----------------- | --------------------------------------------------------------- |
| `npm run build`   | Produktions-Build erstellen                                     |
| `npm run preview` | Produktions-Build lokal wie auf Cloudflare laufen lassen        |
| `npm test`        | automatische Tests                                              |
| `npm run check`   | Typprüfung                                                      |
| `npm run lint`    | Code-Stil prüfen                                                |
| `npm run gen`     | TypeScript-Typen nach Änderung an `wrangler.jsonc` neu erzeugen |

Systemcheck: `/status` zeigt, ob Datenbank und Video-Speicher erreichbar sind.

## Datenbank-Migrationen

- Alle Änderungen am Datenbankschema liegen als SQL-Dateien in `migrations/`
  (`0001_init.sql`, `0002_….sql`, …). Bestehende Dateien werden nie geändert, nur neue angehängt.
- Die App spielt neue Migrationen **beim ersten Aufruf automatisch** ein
  (`src/lib/server/db/migrate.ts`). Dadurch braucht der automatische Deploy keine
  zusätzlichen Datenbank-Rechte.

## Deployment

Jeder Push auf den Branch `main` wird von Cloudflare automatisch gebaut und veröffentlicht
(„Workers Builds“). Die einmalige Einrichtung ist in [`docs/SETUP.md`](docs/SETUP.md) beschrieben.

## Sicherheit

- Keine Passwörter, Schlüssel oder Tokens im Repo. Sensible Werte kommen über
  Cloudflare-Secrets (Dashboard → Worker → Einstellungen → Variablen und Secrets).
- Alle Berechtigungen werden serverseitig geprüft (`src/lib/server/permissions.ts`).
- Passwörter: PBKDF2-SHA256 (100 000 Iterationen) mit Salt. Sessions: zufälliges Token im
  `httpOnly`-Cookie, in der Datenbank nur dessen SHA-256-Hash.
- Login, Registrierung und Anfragen sind gegen zu viele Versuche gebremst (Cloudflare Rate Limiting).

## Projektstruktur (Auszug)

| Pfad                            | Inhalt                                                               |
| ------------------------------- | -------------------------------------------------------------------- |
| `migrations/`                   | Datenbankschema (SQL)                                                |
| `src/lib/server/repo/`          | Datenbankzugriffe (Nutzer, Anfragen, Gruppen, …)                     |
| `src/lib/server/permissions.ts` | zentrale Rechteprüfung                                               |
| `src/routes/(auth)/`            | Login, Registrierung, Passwort-Reset                                 |
| `src/routes/(app)/`             | eingeloggter Bereich (Kalender, Runs, Videos, Notizen, Profil, Team) |
