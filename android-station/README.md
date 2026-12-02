# SP Kamera-Station (Android-App)

Eigenständige Android-App für das **Aufnahme-Handy** der Kamera-Station. Sie ersetzt die
Web-Station `/camera-station` auf Android und kann zusätzlich das **Weitwinkel-Objektiv**
nutzen (z. B. 0,7× beim Pixel 7). Der Chrome-Browser gibt dieses Objektiv nicht frei.

Die Web-App bleibt unverändert. Die App nutzt dieselben Schnittstellen wie die Web-Station
(`/api/station/…`). Alles andere passiert wie gewohnt in der Web-App: Beitreten per QR-Code,
Zuordnen, Videos.

## Installieren

1. Auf GitHub unter **Releases** die neueste „Kamera-Station (Android)“ öffnen und
   `SpeedPlanner-Station.apk` auf dem Handy herunterladen.
2. Die Datei öffnen. Beim ersten Mal fragt Android, ob der Browser „unbekannte Apps installieren“
   darf. Das erlauben, dann **Installieren**.
3. Die App **SP Kamera-Station** öffnen und Kamera und Bluetooth erlauben.

## Benutzen

- **Zeitmessung suchen** → „Verbinden: ScStw…“. Die App merkt sich die Anlage.
- **QR-Code:** Athlet:innen und Coaches scannen ihn mit ihrem Handy und treten in der Web-App bei.
- **Zoomen:** mit zwei Fingern im Bild oder unten auf **0,7× · 1× · 2×** tippen. Der Weitwinkel
  erscheint nur, wenn das Handy ihn hat.
- **Automatisch stoppen** nach X s Kletterzeit (Schieberegler). Wer dann noch klettert, gilt als Sturz.
- **Aufnahme stoppen:** großer roter Knopf.
- **Uploads:** Aufnahmen bleiben auf dem Handy, bis sie hochgeladen sind, auch nach einem Neustart.
- **Testmodus** (unter „Weitere Einstellungen“): Rennen ohne Zeitmessung simulieren.

## Updates

Neue Version wie oben herunterladen und installieren. Wird die App mit dem automatisch erzeugten
Schlüssel gebaut (Standard), meldet Android beim Drüberinstallieren einen Konflikt. Dann die
**alte App zuerst deinstallieren**, vorher aber warten, bis alle Uploads fertig sind.

Mit einem festen Signaturschlüssel entfällt das. Dazu einmalig zwei Repository-Secrets anlegen:
`STATION_KEYSTORE_BASE64` (Keystore als Base64, Alias `station`) und `STATION_KEYSTORE_PASSWORD`.

## Technik

- Kotlin, Jetpack Compose, CameraX (Video H.264/MP4, so hoch wie die Kamera kann bis 4K, 30 Mbit/s, Zoom über
  `setZoomRatio`, also auch unter 1×)
- Bluetooth LE: liest nur `RaceFullState` und `SystemInfo`. Steuerbefehle oder Einstellungen werden
  nie geschrieben.
- Renn-Logik und Protokoll entsprechen `src/lib/station/` der Web-App (Tests in `app/src/test`).
- Build: GitHub Actions (`.github/workflows/android-station.yml`), nur bei Änderungen in diesem Ordner.
