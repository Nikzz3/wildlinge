# Wildlinge – Alpenglühen

Ein eigenständiges Monster-Sammel-Rollenspiel im Stil der Handheld-Klassiker der 2000er:
240 × 160 Pixel, Chiptune-Musik, rundenbasierte Kämpfe – angesiedelt in **Alvenland**, einer
Alpenregion voller Täler, Seen und Gletscher. Du suchst dir einen jungen Wildling aus, fängst
weitere im hohen Gras, holst dir in vier Hallen die Abzeichen und stellst dich auf dem Gipfelhorn
dem Frostmantel, der die Alpenglut löschen will.

Wildlinge ist ein **Originalspiel**. Figuren, Wildlinge, Orte, Texte, Pixelgrafik und Musik sind
in diesem Repository von Grund auf neu entstanden. Das Spiel steht in keiner Verbindung zu
bestehenden Spielereihen oder Marken und wird von deren Rechteinhabern weder unterstützt noch
geprüft.

## Umfang: das komplette Spiel

Vier Kapitel, vier Hallen und das Finale auf dem Gipfel (etwa 2 Stunden):

1. **Moosbach → Pfad 1 → Kieselstadt** – Professorin Arvens Labor, die Wahl deines Partners
   (Sprössli, Zündli oder Biberli), der erste Kampf gegen deinen Rivalen; **Halle 1** (Erde, Hüter Jost).
2. **Pfad 2 → Flüsterwald → Seewil** – der Rivale am Waldrand, der **Frostmantel** testet im Wald etwas
   sehr Kaltes, Forscher Matti hat den dritten Partner für dich; **Halle 2** (Wasser, Hüterin Undine).
3. **Pfad 3 → Glimmerhöhle → Funkenstadt** – das Seeufer, eine Kristallhöhle voller Bergleute, eine
   Stadt unter Strom; Kommandantin Bise hält das **Funkenwerk** besetzt; **Halle 3** (Blitz, Hüterin Zita).
4. **Pfad 4 → Frostalp → Gipfelpfad → Gipfelhorn** – hinauf in den Schnee, der Rivale am Dorfeingang,
   **Halle 4** (Frost, Hüterin Firna), der Bergretter mit Tee, Bise am Pass – und oben an der **Alpenglut**
   Anführer Eisner, der letzte Kampf gegen deinen Rivalen und **Lindglut**, der Wächter der Flamme.

Nach dem Abspann geht es mit „Weiter“ im Gasthaus in Frostalp weiter – endlich mit heißer Schokolade.

Kleiner Tipp: Jeder Partner spielt sich anders. Fang unterwegs neue Wildlinge – gegen Bise, Eisner und
die Hüterinnen hilft ein Team, das mehr als einen Typ abdeckt. Und kauf vor dem Gipfel gut ein!

## Steuerung

| Taste | Funktion |
|---|---|
| Pfeiltasten oder W A S D | Bewegen, Cursor |
| Z, Y, Leertaste oder J | **A** – bestätigen, sprechen, untersuchen |
| X, Rücktaste, K oder Esc | **B** – abbrechen; gedrückt halten zum Rennen |
| Enter | **START** – Menü (Lexikon, Team, Beutel, Trainerpass, Speichern, Optionen) |
| Umschalt oder Tab | **SELECT** |

Auf dem Smartphone erscheinen Steuerkreuz und Tasten im Hochformat unter dem Spiel und im
Querformat seitlich. Halte **B** und eine Richtung gleichzeitig gedrückt, um zu rennen.

Im Optionsmenü lassen sich Textgeschwindigkeit, Lautstärke und Kampfanimationen einstellen.
Vollbild: Menü *Ansicht → Vollbild*.

## Starten

Voraussetzung: ein aktuelles [Node.js](https://nodejs.org/) (entwickelt mit Node 24).

```sh
npm install      # Abhängigkeiten installieren
npm start        # bauen und als Desktop-App (Electron) starten
```

Das gebaute Spiel (`dist/index.html`) läuft auch in einem normalen Browser; der Spielstand
liegt dann im `localStorage`.

### Desktop-App erstellen

```sh
npm run package  # erstellt release/Wildlinge-<plattform>-<arch>/ (Standard: aktuelles System)
npm run package -- win32 x64  # Windows-Version (geht auch vom Mac aus)
npm run dmg      # macOS-DMG zum Installieren per Drag & Drop (release/Wildlinge-macos-<arch>.dmg; braucht macOS)
npm run appimage # Linux-AppImage mit Startmenü-Eintrag (release/Wildlinge-linux-x64.AppImage)
npx tsx scripts/make-icon.ts   # App-Icons und Website-Symbol neu erzeugen
```

### Website und Releases

Jeder Push auf `master` startet `.github/workflows/release.yml`: CI-Checks → Desktop-Apps für Windows,
macOS (arm64 + x64) und Linux → GitHub-Release `v<version>`. Sobald diese Checks grün sind, baut
Railway aus demselben Commit die Download-Website (`.railway/railway.ts` → `website/Dockerfile`) und
veröffentlicht sie. Die Website liegt in `website/`; der Browser-Build des Spiels kommt unter `play/` dazu
(`npm run site` baut alles nach `_site/`).
Für das Vorschaubild verwendet der Build `SITE_ORIGIN` (z. B. `https://spiel.example.org`), sonst
`RAILWAY_PUBLIC_DOMAIN`. Ohne beide Angaben verweist das Bild auf die Datei im GitHub-Repository.

- Versionen folgen Semver (`MAJOR.MINOR.PATCH`). Jeder Push auf `master` veröffentlicht automatisch den
  nächsten Patch (`v1.0.1`, `v1.0.2`, …; `scripts/version.mjs`). `MAJOR.MINOR` steht in `package.json`
  und wird von Hand erhöht (z. B. `1.1.0` → nächste Release `v1.1.0`).
- Die Version wird ins Spiel gebaut und steht unten rechts auf dem Titelbildschirm (lokal: `…-dev`).
- Die Download-Links zeigen auf `releases/latest/download/<datei>`; die Dateinamen deshalb nicht ändern.
- Mit `npx tsx scripts/render-cover.ts` lassen sich Titelbild, Abzeichen und Lexikonbilder aus der Spielgrafik neu erzeugen.
- Für die Vorschau mit Musik und Spiel `npm run site` ausführen und `_site/index.html` öffnen.

## Grafik

Die Pixelgrafik wird mit WebGL 2 beleuchtet: Schatten, Spiegelungen, Dunst und Glühen entstehen in
Bildschirmauflösung, Figuren, Texte und Menüs bleiben pixelgenau. Ohne WebGL 2 oder ohne Grafikkarte
erscheint automatisch die flache Darstellung; `?gfx=flat` in der Adresse erzwingt sie im Browser.

## Spielstand

Gespeichert wird über *START → SPEICHERN*. Zusätzlich speichert das Spiel alle zwei Minuten Spielzeit
automatisch, sobald man in der Oberwelt frei herumläuft (kein Menü, kein Dialog); eine kleine Diskette oben
rechts zeigt das an. Ein neues Spiel überschreibt einen bestehenden Spielstand erst, wenn man es einmal von
Hand speichert. Nach dem Finale speichert das Spiel ebenfalls automatisch.
Die Desktop-App legt den Spielstand als `save.json` im Benutzerdatenordner ab:

- macOS: `~/Library/Application Support/wildlinge/save.json`
- Windows: `%APPDATA%\wildlinge\save.json`
- Linux: `~/.config/wildlinge/save.json`

Um auf einem anderen Computer weiterzuspielen: *OPTIONEN → SPIELSTAND ÜBERTRAGEN → Exportieren* speichert
den zuletzt gespeicherten Spielstand als `wildlinge-spielstand.json`. Auf dem anderen Computer die Datei im
Titelbild unter *OPTIONEN → SPIELSTAND ÜBERTRAGEN → Importieren* auswählen (ersetzt den dortigen Spielstand
nach einer Rückfrage), danach geht es mit *Weiter* weiter. Das klappt zwischen Desktop-App und Browser in
beide Richtungen.

## Entwicklung und Tests

Jeder Pull Request durchläuft `.github/workflows/ci.yml` (dieselben Checks laufen vor jeder Release):
Oxlint, Typecheck, Vitest, die Playwright-Tests für Website und Spiel sowie die Electron-Rauchtests
mit dem Linux-AppImage und der macOS-DMG für Apple Silicon.

```sh
npm run lint                   # Oxlint für JavaScript und TypeScript
npm run typecheck              # TypeScript (strict)
npm test                       # Vitest: Spiellogik, Daten, Karten, die Welt in Story-Reihenfolge
npm run test:site              # Website bauen und in Chromium Version, Downloadlinks und Spielstart prüfen
npm run e2e                    # bauen + Playwright-Szenarien in Chromium (scripts/e2e/*.mjs)
E2E_JOBS=4 npm run e2e         # 4 Szenarien gleichzeitig (sonst so viele, wie der Rechner gerade frei hat)
node scripts/e2e.mjs 50        # nur das komplette Kapitel 1 (CH1_STARTER=zuendli, CH1_SHOTS=1 für Screenshots)
node scripts/e2e.mjs 51        # nur das komplette Kapitel 2 (CH2_STARTER=…, CH2_SHOTS=1)
node scripts/e2e.mjs 52        # nur das komplette Kapitel 3 (CH3_STARTER=…, CH3_SHOTS=1 → out/shots/ch34/)
node scripts/e2e.mjs 53        # Kapitel 4, Finale, Abspann, „Weiter“ (CH4_STARTER=…, CH4_SHOTS=1 → out/shots/ch34/)
node scripts/e2e.mjs fuzz      # Zufallseingaben an Orten aus allen Kapiteln (FUZZ_SEEDS, FUZZ_FRAMES)
npx tsx scripts/balance-ch1.ts # Balance-Simulation von Kapitel 1 für alle drei Partner
npx tsx scripts/balance-ch4.ts # … bis Kapitel 4 (balance-ch2.ts, balance-ch3.ts entsprechend)
npx tsx scripts/balance-at.ts boss_eisner 37   # ein einzelner Kampf auf festem Level
npx tsx scripts/render-map.ts pfad_3 gipfelhorn   # Karten als PNG nach out/maps/
node scripts/render-capture.mjs survey out/bilder        # jeder Ort, Kampf und Bildschirm als PNG (echte Grafikkarte, Linux)
node scripts/render-capture.mjs film out/film.mp4        # 14 Sekunden Spiel als Video (braucht ffmpeg)
node scripts/render-bench.mjs neu=dist?gfx=0 flach=dist?gfx=flat   # Bildzeiten auf der echten Grafikkarte
E2E_GFX=0 node scripts/e2e.mjs                           # alle Szenarien mit Licht (sonst zeichnet CI ohne)
node scripts/electron-smoke.mjs [pfad/zur/app]   # Electron-Rauchtest
```

Code-Bezeichner und Kommentare sind englisch, alle Spieltexte deutsch. Aufbau, Stil und
Konventionen: `docs/DESIGN.md`; Welt und Geschichte: `docs/WORLD.md`.
