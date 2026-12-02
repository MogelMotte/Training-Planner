# Kamera-Station

Ein Android-Handy (Chrome) filmt automatisch jedes Rennen an der Speed-Wand. Gestartet und
gestoppt wird über die **ScStw-Zeitmessung** (Bluetooth). Die Videos landen in einem Pool, aus dem
Athlet:innen und Coaches jede Bahn genau einmal einem Run zuordnen.

## Ablauf

1. **Station öffnen:** `https://<app>/camera-station` auf dem Handy am Stativ, ohne Login. Die
   Station meldet sich beim ersten Mal selbst an (eigene Geräte-Identität, gespeichert im Browser).
2. **Kamera wählen** und **„Zeitmessung verbinden“** antippen (Bluetooth-Auswahl: „ScStw“).
3. **Beitreten:** Eine Person scannt den QR-Code, meldet sich an und wählt das **Training**
   (Vorschlag aus dem Kalender, sonst direkt neu anlegen). Dann wählt sie, **wer die Videos bekommt**:
   - **Alle im Training:** alle Athlet:innen, die in diesem Training eingetragen sind. Nur eine Person
     muss scannen. Das dürfen Coaches der Gruppe und alle, die selbst im Training eingetragen sind.
   - **Nur ich:** nur die Person selbst.

   Die Verbindung gilt 5 Stunden. Beenden kann sie, wer gescannt hat, die betroffene Person selbst
   bzw. ein Coach der Gruppe.

4. **Scharf:** Die Station nimmt nur auf, wenn alle vier Bedingungen erfüllt sind:
   - jemand ist verbunden
   - die Zeitmessung ist verbunden
   - die Kamera ist bereit
   - der Modus wird unterstützt
5. **Aufnahme:**
   - Start bei `STARTING`.
   - Ende 1 s, nachdem alle Bahnen im Ziel sind.
   - Sofortiges Ende bei Abbruch und bei einem Fehlstart ohne weiterkletternde Bahn.
   - Automatischer Stopp nach einer einstellbaren Kletterzeit (Schieberegler an der Station,
     3–15 s, Standard 15 s). Wer dann noch klettert, wird als **Sturz** gewertet, denn die
     Zeitmessung bekommt Stürze nicht immer mit.
   - Jederzeit von Hand stoppbar („Aufnahme stoppen“), dann „Ohne Ergebnis“ auf offenen Bahnen.
   - Sehr kurze Aufnahmen (< 2 s) ganz ohne Messwerte werden nicht gespeichert.
   - Ein neues Rennen schließt das vorherige ab.
6. **Upload:** Jede Aufnahme kommt zuerst in eine lokale Warteschlange (IndexedDB). Erst danach wird
   sie ins MP4-Format gebracht und hochgeladen, mit automatischen Wiederholungen.
7. **Pool aufräumen:** Nach links wischen blendet eine Aufnahme nur für einen selbst aus
   (mit „Rückgängig“), für alle anderen bleibt sie sichtbar. Nach rechts wischen heißt „behalten“:
   Mit genau einer eigenen offenen Bahn wird sie direkt zugeordnet, sonst fragt die App nach der
   Bahn. Zum Aktualisieren oben nach unten ziehen.
8. **Zuordnen:** Unter „Videos → Aufnahmen zum Zuordnen“ (`/videos/aufnahmen`):
   - Athlet:innen tippen „Das bin ich“, Coaches wählen die Person.
   - Das legt im Training vom Beitreten einen Run mit Zeit, Reaktionszeit und Status sowie das
     Video dazu an.
   - Rückgängig ist innerhalb von 3 Tagen möglich.

## Architektur

| Teil                               | Datei                                                         |
| ---------------------------------- | ------------------------------------------------------------- |
| ScStw-Protokoll (Protobuf-Decoder) | `src/lib/station/scstw.ts`                                    |
| Renn-Logik (Start/Stopp)           | `src/lib/station/race.ts`                                     |
| Bluetooth (nur lesen)              | `src/lib/station/ble.ts`                                      |
| Warteschlange + Upload             | `src/lib/station/queue.ts`, `src/lib/station/client.ts`       |
| Station-Seite                      | `src/routes/camera-station/`                                  |
| Beitreten                          | `src/routes/(app)/station/beitreten/`                         |
| Pool / Zuordnen                    | `src/routes/(app)/videos/aufnahmen/`                          |
| Server-Logik                       | `src/lib/server/repo/stations.ts`                             |
| API der Station                    | `src/routes/api/station/*` (Header `x-station: ID:Schlüssel`) |
| Video ansehen (Pool)               | `src/routes/api/aufnahmen/[id]/datei`, `…/bild`               |
| Aufräumen                          | `src/routes/api/intern/aufraeumen` + stündlicher Cron         |
| Datenbank                          | `migrations/0012_camera_station.sql`                          |

### Wichtige Entscheidungen

- **Zugriff wird beim Rennstart festgehalten**
  - Die Station meldet den Start sofort (`/api/station/aufnahmen/start`). Der Server speichert dann,
    wer zu diesem Zeitpunkt verbunden war und in welches Training die Aufnahme gehört
    (`station_recording_access`).
  - Ist die Station offline, passiert das beim Upload. Maßgeblich bleibt die Startzeit der
    Aufnahme.
  - Wer erst während eines Rennens beitritt, bekommt dieses Rennen nicht.
- **Einzelverbindung vor Gruppe:** Pro Athlet:in gibt es genau einen Zugriffseintrag. Eine
  Einzelverbindung gewinnt gegen eine Gruppe, sonst gilt die zuletzt beigetretene Verbindung.
- **Eine Verbindung pro Kontext:** Ein neuer Beitritt beendet die vorherige Verbindung derselben
  Person bzw. Gruppe, auch an einer anderen Station. Verbindungen werden nie gelöscht, nur beendet.
  So bleibt nachvollziehbar, wer wann verbunden war.
- **Eine Datei, bis zu zwei Bahnen**
  - Zuordnen legt einen Run und einen Video-Eintrag an. Der Video-Eintrag zeigt auf dieselbe Datei
    in R2, es gibt also keine Kopie.
  - Gelöscht wird eine Datei nur, wenn weder ein Video-Eintrag noch eine Aufnahme sie nutzt
    (`deleteFilesIfUnused`).
- **Atomares Zuordnen:** Ein einziger D1-Batch setzt die Bahn auf „zugeordnet“ (nur wenn sie noch
  frei und nicht abgelaufen ist) und legt Run und Video an, abhängig davon. Ein gleicher `claimKey`
  liefert dasselbe Ergebnis (Wiederholung bei Netzfehler). Ein zweiter Versuch einer anderen
  Person bekommt „schon zugeordnet“ (409).
- **Ablauf nach 3 Tagen ab Aufnahmebeginn**
  - Abgelaufene Aufnahmen lassen sich sofort nicht mehr zuordnen, auch wenn der Cron noch nicht
    gelaufen ist.
  - Der stündliche Cron löscht abgelaufene Aufnahmen. Die Dateien bleiben nur, wenn sie
    zugeordnet wurden.
- **Neuer Status „Ohne Ergebnis“ (`unfinished`)** für Runs ohne Ergebnis von der Zeitmessung, etwa
  bei Abbruch oder Zeitlimit. Es werden nie Zeiten erfunden.
- **Cron:** Der SvelteKit-Adapter erzeugt den Worker bei jedem Build neu. `scripts/add-cron.mjs`
  ergänzt danach einen `scheduled`-Einstieg, der intern `/api/intern/aufraeumen` aufruft. Der
  Zeitplan steht in `wrangler.jsonc` (`23 * * * *`).

## Annahmen zum ScStw-Protokoll

- Die Station verwendet:
  - Service `97ed638a-690f-4ce4-bb12-d9c4e0010000`
  - `RaceFullState` (`…0001`): lesen und Benachrichtigungen
  - `SystemInfo` (`…0004`): einmal lesen
- **Command (`…0002`) und Settings (`…0003`) werden nie benutzt.** Die Station ist ein reiner
  Beobachter.
- Die Nutzdaten sind Protobuf ohne Rahmen.
- Benachrichtigungen können zusammengefasst werden, also einzelne Zustände fehlen. Ein Timer-Wert 0
  bedeutet im Protobuf „nicht gesetzt“ und wird ignoriert. Als neues Rennen gilt nur ein erneutes
  `STARTING` oder ein Timer, der mindestens 4 s kleiner ist als zuvor und als die seit
  Aufnahmebeginn vergangene Zeit, sodass einzelne Ausreißer ein Video nicht mehr teilen. Die Logik
  erkennt den Ablauf deshalb über Zustand und Renn-Timer: Ein kleinerer Timer bedeutet ein neues
  Rennen.
- Reaktionszeit = Rohwert − 3000 ms (Rohwert ab Beginn der Startsequenz). 0 bedeutet „nicht
  gemessen“.
- Kletterzeit in ms ab dem dritten Piepton. 0 bedeutet „nicht gemessen“.
- **Modus** aus dem Zusatzzustand der Bahnen:
  - Unterstützt: Training klassisch, Wettkampf klassisch
  - Nicht unterstützt: Staffel, „Start beim Loslassen“ (Station wird nicht scharf)
- **Bahn A = links, Bahn B = rechts** (Annahme, bitte an der echten Anlage prüfen).
- Zur Wiedererkennung der Anlage dient der erste `publicKeyDigest` aus `SystemInfo`, sonst `sha256`,
  sonst Name + Geräte-ID. Damit verhindert der Server, dass zwei Stationen gleichzeitig dieselbe
  Zeitmessung aufnehmen.

## Kamera-Auswahl, Bildausschnitt und Zoom

- **Kamera:** Liste mit den Namen, die das Gerät liefert.
- **Bildausschnitt:**
  - **Ganzer Sensor (4:3)** ist der Standard und zeigt am meisten von der Wand (ca. 1440×1080).
  - **Breit (16:9)** nimmt in 1920×1080 auf, schneidet aber einen Teil des Sensors ab.
- **Zoomen:** mit zwei Fingern im Vorschaubild (am PC mit dem Mausrad), so weit die Kamera es erlaubt.
  Die Stufe wird gemerkt.
- **Weitwinkel (Grenze des Browsers):** Chrome auf Android gibt Websites in der Regel nur die
  Hauptkamera frei. Ein Ultraweitwinkel-Objektiv (z. B. 0,7× beim Pixel 7) ist dann weder als eigene
  Kamera noch über Zoom unter 1× erreichbar. Die Station zeigt an, wie viele Kameras und welchen
  Zoombereich das Gerät meldet.
- **Mehr Bild trotzdem:** 4:3 nutzen, das Handy weiter weg stellen oder einen Clip-on-Weitwinkel-Aufsatz
  verwenden.

## Sicherheit und Datenschutz

- Die Station hat eine eigene, eng begrenzte Identität. Der Server speichert nur einen Hash des
  Schlüssels. Die Station darf nur:
  - ihren Status abfragen
  - eigene Aufnahmen melden und hochladen
- **QR-Code**
  - Er enthält nur einen kurzlebigen Code (10 min, wechselt alle ~5 min).
  - Er ist nur zusammen mit einem Login brauchbar und enthält sonst nichts Persönliches.
- **Aufnahmen sehen und zuordnen**
  - Nur Personen mit Zugriffseintrag und deren Coaches.
  - Videos nur über die geprüfte API, keine öffentlichen Datei-URLs.
  - Die Pool-Ansicht gibt es nur, solange eine Bahn offen ist.
- **Bremsen:**
  - Rate-Limits auf Anmeldung, Rennstart, Beitreten und Zuordnen
  - max. 30 offene Uploads und 400 Aufnahmen pro Tag und Station
  - Größen- und Formatprüfung (MP4, bis 4K, 60 FPS, 400 MB)
- **Hinweis für Nutzer:innen:** Jedes Video zeigt beide Bahnen. Es ist 3 Tage für alle sichtbar,
  die beim Start verbunden waren, und für deren Coaches. Der Hinweis steht auf der Station und beim
  Beitreten.

## Grenzen

- Web Bluetooth gibt es praktisch nur in Chrome/Edge auf Android und Desktop, **nicht auf iPhone**.
- Fällt Bluetooth mitten im Rennen aus, läuft die Aufnahme weiter und endet spätestens nach dem
  Zeitlimit. Nach dem Wiederverbinden startet keine Aufnahme mitten in einem Rennen.
- Ändert sich eine Gruppe zwischen Rennstart und einem verspäteten Upload, gilt der Stand beim
  Upload. Normalerweise passiert das nicht, weil der Start sofort gemeldet wird.
- Löscht man die Browserdaten der Station, entsteht eine neue Identität. Noch nicht hochgeladene
  Aufnahmen der alten lassen sich dann nicht mehr hochladen und erscheinen als Fehler.
- Der Bildschirm muss an bleiben (Wake Lock, wird automatisch angefordert). Wechselt die Seite in
  den Hintergrund, kann Android die Kamera pausieren.

## Testen

### Automatisch (`npm test`)

- Protokoll-Decoder, Reaktionszeit, Modi
- Renn-Logik: zwei Bahnen, eine Bahn, Fehlstart, Abbruch, Zeitlimit, Sturz, neues Rennen im
  Nachlauf, fehlende Übergänge, Reconnect, nicht scharf, Start beim Loslassen
- **Server**
  - Anmeldung und Berechtigungen
  - Beitreten, Wechseln und Trennen
  - verspätet Beitretende
  - Einzel vor Gruppe
  - verspäteter Upload
  - Zuordnen: idempotent, exklusiv, gleichzeitig
  - Rückgängig, gelöschtes Training, Ablauf und Aufräumen
  - eine Station pro Zeitmessung

### Im Browser ohne Hardware

`/camera-station?simulation=1` zeigt Knöpfe für Start, Läuft, Ziel, Fehlstart, Abbruch und
Loslassen-Modus. Mit Chrome und einer Fake-Kamera
(`--use-fake-device-for-media-stream --use-fake-ui-for-media-stream`) lässt sich so der ganze Ablauf
durchspielen: Beitreten, Aufnahme, Upload, Pool, Zuordnen.

### Mit echter Hardware (manuell)

1. Android-Handy mit Chrome, die App per HTTPS öffnen: `/camera-station`. Kamera erlauben, die
   Rückkamera wählen und die Wand ins Bild nehmen.
2. „Zeitmessung verbinden“ → ScStw auswählen. Die Checkliste zeigt „Zeitmessung verbunden (Name)“.
3. Mit einem zweiten Handy den QR-Code scannen, anmelden, Training wählen, „Verbinden“. Nach
   spätestens ~8 s zeigt die Station „1 einzeln“ und „Bereit“.
4. **Rennen mit zwei Bahnen:**
   - Erwartet: Das rote Banner erscheint bei Startbeginn und verschwindet ~1 s nach dem zweiten
     Zielanschlag.
   - Das Ergebnis unter „Letztes Rennen“ stimmt mit der Anzeige der Zeitmessung überein.
5. **Fehlstart auf einer Bahn, andere klettert:** Die Aufnahme läuft bis zum Ziel der anderen Bahn.
   **Fehlstart ohne weitere Bahn:** Die Aufnahme endet sofort.
6. **Rennen an der Zeitmessung abbrechen/zurücksetzen:** Die Aufnahme endet sofort, beide Bahnen
   stehen als „Ohne Ergebnis“.
7. **Niemand klettert:** Die Aufnahme endet nach der eingestellten Zeit (höchstens 15 s nach dem Start).
8. **Modus auf „Start beim Loslassen“ stellen:** Die Station meldet „Modus nicht unterstützt“ und
   nimmt nicht auf.
9. **Bluetooth am Handy kurz aus- und wieder einschalten:** Die Station verbindet sich selbst neu,
   Status „Verbinde …“.
10. **WLAN aus, ein Rennen laufen lassen, WLAN wieder an:** Die Aufnahme bleibt in „Uploads“ und wird
    danach automatisch hochgeladen.
11. **Auf dem zweiten Handy:**
    - Unter „Videos“ den Hinweis „Aufnahmen zum Zuordnen“ öffnen und „Das bin ich“ wählen.
    - Danach erscheint der Run im Training (Seite „Runs“), mit Video, Zeit, Reaktionszeit und
      Bahn links/rechts.
    - **Bahnen-Zuordnung A/B ↔ links/rechts prüfen.**
12. Eine zweite Person ordnet dieselbe Bahn zu → Meldung „schon zugeordnet“.
