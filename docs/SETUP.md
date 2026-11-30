# Einmalige Einrichtung auf Cloudflare

Diese Schritte machst du nur **einmal**. Danach wird jeder Push auf `main` automatisch veröffentlicht.
Alles passiert im Cloudflare-Dashboard: <https://dash.cloudflare.com> (mit deinem Konto einloggen).

> Hinweis: Cloudflare benennt Menüpunkte ab und zu um. Wenn ein Name nicht genau passt,
> such nach dem ähnlichsten Eintrag oder nutze die Suche oben im Dashboard.

---

## Schritt 1 – R2 (Video-Speicher) aktivieren und Bucket anlegen

1. Links im Menü auf **Storage & Databases → R2 Object Storage** (oder kurz **R2**) klicken.
2. Falls R2 noch nicht aktiv ist: auf **R2 abonnieren / Purchase R2 Plan** klicken.
   - Cloudflare verlangt dafür eine Zahlungsmethode (Kreditkarte oder PayPal).
   - **Bis 10 GB Speicher ist R2 kostenlos**, Downloads (Videos ansehen) kosten bei R2 nie etwas.
3. Auf **Create bucket / Bucket erstellen** klicken.
   - **Name:** `training-planner-videos` (genau so schreiben)
   - **Location:** _Automatic_ lassen oder _Western Europe (WEUR)_ wählen
   - Alles andere unverändert lassen. Der Bucket bleibt **privat** (kein „Public Access“ einschalten!).
4. **Create bucket** klicken. Fertig.

## Schritt 2 – D1 (Datenbank) anlegen

1. Links im Menü auf **Storage & Databases → D1 SQL Database** klicken.
2. **Create Database / Datenbank erstellen** klicken.
   - **Name:** `training-planner-db` (genau so schreiben)
   - **Location:** _Western Europe (WEUR)_
3. **Create** klicken.
4. Auf der Seite der neuen Datenbank steht eine **Database ID** – eine lange Zeichenkette wie
   `a1b2c3d4-e5f6-7890-abcd-ef1234567890`. **Kopier sie und schick sie mir (Claude).**
   Die ID ist kein Geheimnis, sie darf ins Repo. Ich trage sie in `wrangler.jsonc` ein.

## Schritt 3 – GitHub mit Cloudflare verbinden (automatisches Deployment)

> Mach diesen Schritt erst, **nachdem** ich die Database ID eingetragen habe und es den Branch
> `main` auf GitHub gibt – sonst schlägt der erste Build fehl (das wäre aber harmlos).

1. Links im Menü auf **Compute → Workers & Pages** klicken.
2. **Create application / Anwendung erstellen** klicken.
3. **Import a repository / Mit GitHub verbinden** wählen.
4. Falls gefragt: GitHub-Konto verbinden und der **Cloudflare-GitHub-App** Zugriff auf das Repository
   `MogelMotte/Training-Planner` geben („Only select repositories“ → dieses Repo auswählen).
5. Das Repository `Training-Planner` auswählen.
6. Einstellungen:
   | Feld                  | Wert                                      |
   | --------------------- | ----------------------------------------- |
   | Project name / Name   | `training-planner` (muss genau so heißen) |
   | Production branch     | `main`                                    |
   | Build command         | `npm run build`                           |
   | Deploy command        | `npx wrangler deploy`                     |
   | Root directory / Pfad | leer lassen (bzw. `/`)                    |
   | API token             | „Create new token“ (automatisch)          |
7. Unter **Advanced / Erweitert** (falls vorhanden): **Builds for non-production branches**
   bzw. **Preview builds** **ausschalten**. Grund: Vorschau-Versionen würden sonst auf dieselbe
   echte Datenbank zugreifen.
8. **Deploy / Speichern und bereitstellen** klicken.

Nach 1–3 Minuten ist die App erreichbar unter:
**<https://training-planner.andrinzedler.workers.dev>**

Prüfen: <https://training-planner.andrinzedler.workers.dev/status> sollte bei
**Datenbank** und **Video-Speicher** jeweils „OK“ zeigen.

## Ab jetzt

- Ich (Claude) öffne nach jeder Bau-Phase einen **Pull Request** auf GitHub.
- Du öffnest ihn auf github.com, klickst auf **Merge pull request** → **Confirm merge**.
- Cloudflare baut und veröffentlicht dann automatisch. Den Fortschritt siehst du im Dashboard
  unter **Workers & Pages → training-planner → Deployments**.

## Später: Secrets

Falls die App einmal geheime Werte braucht (z. B. einen Schlüssel für E-Mail-Versand), werden sie
**nie** ins Repo geschrieben, sondern im Dashboard eingetragen:
**Workers & Pages → training-planner → Settings → Variables and Secrets → Add → Type: Secret**.
Ich sage dir dann genau, welchen Namen und Wert du eintragen musst.
