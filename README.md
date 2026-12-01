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

## Testdaten (Seed)

```bash
npm run seed
```

Legt in der **lokalen** Datenbank Demo-Daten an: 1 Coach, 3 Athlet:innen (Mia, Leo, Nina) in der
Gruppe „Speed Kader“, Trainings der letzten 4 und nächsten 2 Wochen (Kraft, Wand, Ausdauer), über
100 Beispiel-Runs mit Fortschritt, eine Maximalkraft-Phase, einen Wettkampf, eine Klausur, eine
Krankmeldung, Kraftwerte und Notizen. Danach `npm run dev` oder `npm run preview` starten und anmelden:

| Konto                     | Passwort   |
| ------------------------- | ---------- |
| `coach@demo.speedplanner` | `demo1234` |
| `mia@demo.speedplanner`   | `demo1234` |
| `leo@demo.speedplanner`   | `demo1234` |
| `nina@demo.speedplanner`  | `demo1234` |

Das Skript kann beliebig oft laufen – alte Demo-Daten werden vorher gelöscht.
Mit `npm run seed -- --remote` landen die Daten in der **echten** Datenbank auf Cloudflare
(braucht `npx wrangler login`). Das ist nur zum Ausprobieren gedacht: Die Demo-Konten haben ein
bekanntes Passwort und sollten danach wieder gelöscht werden (Skript erneut ausführen und die
Zeilen in der D1-Konsole entfernen, oder die Konten in Ruhe lassen und nicht weitergeben).

## App installieren (PWA)

- **Android/Chrome:** Profil → „App auf dem Startbildschirm installieren“ (oder Browser-Menü → „App installieren“).
- **iPhone/iPad:** in Safari auf „Teilen“ → „Zum Home-Bildschirm“ (Anleitung auch im Profil).
- Ein Service Worker (`src/service-worker.ts`) speichert die App-Dateien zwischen; ohne Internet erscheint
  eine Offline-Seite bzw. ein roter Hinweis. Daten (API, Videos) werden bewusst nie zwischengespeichert.

## Datenbank-Migrationen

- Alle Änderungen am Datenbankschema liegen als SQL-Dateien in `migrations/`
  (`0001_init.sql`, `0002_….sql`, …). Bestehende Dateien werden nie geändert, nur neue angehängt.
- Die App spielt neue Migrationen **beim ersten Aufruf automatisch** ein
  (`src/lib/server/db/migrate.ts`). Dadurch braucht der automatische Deploy keine
  zusätzlichen Datenbank-Rechte.

## Videos

- **Die gesamte Videoverarbeitung läuft im Browser** (`src/lib/video/process.ts`), nie auf dem Server:
  - Videos werden auf max. **1920×1080 (Hoch- oder Querformat) und 60 FPS** als **MP4 (H.264 + AAC)**
    heruntergerechnet – mit WebCodecs über [Mediabunny](https://mediabunny.dev), als Fallback mit
    ffmpeg.wasm. Kleinere Videos werden nie hochskaliert; passende Videos werden unverändert hochgeladen.
  - Das Vorschaubild (JPEG) entsteht ebenfalls im Browser.
- **Upload** in Teilen à 20 MB über `/api/videos/…` in den privaten R2-Bucket. Der Worker reicht die
  Daten nur durch.
- **Grenzen** stehen in `src/lib/video/limits.ts` (z. B. `MAX_VIDEO_BYTES = 200 MB`). Der Server prüft
  vor dem Upload die Angaben, zählt während des Uploads die Bytes mit und liest danach nur die
  **MP4-Kopfdaten** (Auflösung, FPS, Codec – ohne zu dekodieren). Zu große Videos werden gelöscht und
  mit einer deutschen Fehlermeldung abgelehnt.
- Abspielen nur über `/api/videos/[id]/datei` nach Rechteprüfung (mit Vorspulen/Range-Requests).

## Kamera-Station

Automatische Rennaufnahme mit der ScStw-Zeitmessung (Bluetooth, nur lesend): Station unter
`/camera-station`, Beitreten per QR-Code, Zuordnen unter `/videos/aufnahmen`. Details, Protokoll-
Annahmen und Test-Anleitung mit echter Hardware: [`docs/kamera-station.md`](docs/kamera-station.md).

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
