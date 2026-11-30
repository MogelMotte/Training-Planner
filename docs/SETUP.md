# Einmalige Einrichtung auf Cloudflare

Diese Schritte machst du nur **einmal**. Danach wird jeder Push auf `main` automatisch veröffentlicht.
Alles passiert im Cloudflare-Dashboard: <https://dash.cloudflare.com> (mit deinem Konto einloggen).

> Hinweis: Cloudflare benennt Menüpunkte ab und zu um. Wenn ein Name nicht genau passt,
> such nach dem ähnlichsten Eintrag oder nutze die Suche oben im Dashboard.

---

## Schritt 1 – R2 (Video-Speicher) aktivieren

R2 ist der Speicher für die Videos. Er muss in deinem Konto einmalig „eingeschaltet“ werden.

1. Öffne diesen Link (du landest direkt auf der R2-Seite deines Kontos):
   <https://dash.cloudflare.com/?to=/:account/r2/overview>
   - Alternativ: links im Menü **Storage & Databases** aufklappen → **R2 Object Storage**.
2. Wenn R2 noch nicht aktiv ist, siehst du eine Info-Seite mit einem Knopf wie
   **„Purchase R2 Plan“**, **„Add R2 subscription to my account“** oder **„R2 abonnieren“**. Klick darauf.
3. Cloudflare fragt nach einer **Zahlungsmethode** (Kreditkarte oder PayPal). Trag sie ein und bestätige.
   - Keine Sorge wegen Kosten: **Bis 10 GB Speicher pro Monat ist R2 gratis.** Videos ansehen
     (Downloads) kostet bei R2 grundsätzlich nichts. Erst ab 10 GB kostet jedes weitere GB ca.
     1,5 Cent pro Monat.
   - Tipp: Unter **Manage Account → Billing → Notifications** kannst du dir eine E-Mail schicken
     lassen, falls jemals Kosten anfallen.
4. Nach der Bestätigung landest du auf der **R2-Übersicht** („Overview“). R2 ist jetzt aktiv.

## Schritt 2 – R2-Bucket anlegen

Ein „Bucket“ ist ein Ordner im Speicher. Die App braucht genau einen.

1. Auf der R2-Übersicht oben rechts auf **„Create bucket“** klicken.
2. Formular ausfüllen:
   | Feld                                      | Was du eingibst / auswählst                                          |
   | ----------------------------------------- | -------------------------------------------------------------------- |
   | **Bucket name**                           | `training-planner-videos` – exakt so, alles klein, mit Bindestrichen |
   | **Location**                              | **Automatic** lassen (oder „Western Europe (WEUR)“ – beides ist ok)  |
   | **Specify jurisdiction** (falls sichtbar) | **nicht** anhaken                                                    |
   | **Default Storage Class**                 | **Standard** (nicht „Infrequent Access“)                             |
3. Unten auf **„Create bucket“** klicken.
4. Du siehst jetzt die (leere) Seite des Buckets. **Nichts weiter einstellen** – insbesondere
   **kein „Public Access“ / „Public Development URL“ / „Custom Domain“ einschalten.** Die Videos
   sollen privat bleiben; die App holt sie selbst, nachdem sie die Berechtigung geprüft hat.

✅ Kontrolle: Auf <https://dash.cloudflare.com/?to=/:account/r2/overview> steht der Bucket
`training-planner-videos` in der Liste.

## Schritt 3 – D1-Datenbank anlegen

1. Öffne diesen Link: <https://dash.cloudflare.com/?to=/:account/workers/d1>
   - Alternativ: links im Menü **Storage & Databases** → **D1 SQL Database**.
2. Oben rechts auf **„Create Database“** klicken.
3. Formular ausfüllen:
   | Feld              | Was du eingibst / auswählst                            |
   | ----------------- | ------------------------------------------------------ |
   | **Name**          | `training-planner-db` – exakt so                       |
   | **Data location** | **„Location hint“** wählen → **Western Europe (WEUR)** |
   |                   | (nicht „Specify jurisdiction“ wählen)                  |
4. Auf **„Create“** klicken.
5. Du landest auf der Seite der neuen Datenbank. Dort steht (oben oder rechts im Bereich
   „Database ID“ bzw. unter **Settings**) eine **Database ID**. Sie sieht ungefähr so aus:
   `a1b2c3d4-e5f6-7890-abcd-ef1234567890` (32 Zeichen mit 4 Bindestrichen).
   Daneben gibt es meist ein kleines **Kopier-Symbol**.
6. **Kopier die Database ID und schick sie mir (Claude) in den Chat.**
   Die ID ist kein Geheimnis – damit allein kann niemand auf die Datenbank zugreifen.
   Ich trage sie in `wrangler.jsonc` ein.
7. Tabellen musst du **keine** anlegen – das macht die App beim ersten Start selbst.

✅ Kontrolle: Auf <https://dash.cloudflare.com/?to=/:account/workers/d1> steht die Datenbank
`training-planner-db` in der Liste.

## Zwischenschritt – Auf GitHub `main` als Standard-Branch einstellen

Der Branch `main` existiert jetzt. Damit GitHub und Cloudflare ihn als Hauptbranch erkennen:

1. Öffne <https://github.com/MogelMotte/Training-Planner/settings>
2. Im Abschnitt **„Default branch“** auf das Symbol mit den **zwei Pfeilen** (⇄, „Switch to another branch“) klicken.
3. **`main`** auswählen → **„Update“** → Warnung mit **„I understand, update the default branch.“** bestätigen.

## Schritt 4 – GitHub mit Cloudflare verbinden (automatisches Deployment)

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
