# Brick DNN · Umsetzungsplan zum Design-Konzept „Atelier“

Für Opus. Gehört zu [`design-concept.md`](design-concept.md) (dort stehen alle Werte; hier
steht, in welcher Reihenfolge und woran man merkt, dass ein Schritt fertig ist). Bilder wie `12`
oder `22` liegen in [`images/`](images/); `prototype/`, `mockups/`, `tools/` und `fonts/` sind
das Arbeitsmaterial des Konzepts (dort in der Einleitung). Stand `origin/main` `fa8e29f`,
10. Dezember 2026. Launch (Show HN): **13. Januar 2027**.

## Wie arbeiten

- **Ein Schritt = ein PR**, von `main` abgezweigt, klein genug zum Durchsehen. Nach jedem Schritt
  ist die App benutzbar und sieht nicht halb fertig aus.
- **Regeln aus `CLAUDE.md` gelten:** Commits mit Alexander als Autor und Claude als Co-Autor, keine
  weitere Claude-Kennzeichnung; PR-Text als Projektgeschichte (was und warum). Jede UI-Änderung
  folgt `docs/design/wireframe.md`; wo ein Schritt davon abweicht (Konzept, Abschnitt 13), steht es
  im PR, und `wireframe.md` wird **im selben PR** nachgezogen. Erledigte Schritte des
  Migrationsplans dort abhaken.
- **Bilder zu jedem PR**, bevor er gemergt wird: vorher/nachher, Telefon 390 px und Desktop
  1280 px, hell; wo Text eine Rolle spielt EN und DE; dazu mindestens ein Bild dunkel. Die Skripte
  des Konzepts helfen (`tools/cap.mjs`, `tools/shots.mjs`, `tools/landing-shots.mjs`; sie nutzen
  die Daten aus `frontend/landing/screenshots/setup.mjs`). Maße und Farben der Mockups lassen sich
  in `mockups/*.html` im Browser nachmessen.
- **Prüfen vor jedem PR:** `npm test` in `frontend/` (Typen, Prettier, ESLint, Stylelint, Vitest),
  `node scripts/axe-smoke.mjs` gegen die laufende App mit Konto (EN und DE, hell und dunkel: keine
  schweren oder kritischen Befunde), und einmal mit der Tastatur durch die geänderte Ansicht.
- **Was der Prototyp schon zeigt:** Mit allen Änderungen des Patches laufen `tsc` und 1961 von
  2019 Unit-Tests durch (53 übersprungen); die fünf fehlschlagenden betreffen nur den Kopf und die
  Werkzeugleiste (Schritte 2 und 9). `axe-smoke` auf Deutsch, hell und dunkel: 38 Prüfungen ohne
  schwere Befunde.
- **Prototyp als Vorlage, nicht als Code:** `prototype/prototype.patch` und
  `prototype/new-files/` zeigen jede Regel am lebenden Objekt. Übernehmen: Werte und Selektoren.
  Nicht übernehmen: `!important`, Attribut-Selektoren auf Inline-Styles, feste Zustände.
- **Reihenfolge:** erst das Aussehen (Schritte 1–5, sofort sichtbar), dann das Gerüst (6–8, Phase 2
  des Wireframes), dann der Weg (9–10, aus Phase 3), dann die Bilder der Landing (11).

## Übersicht

| # | PR | Größe | Wann | Hängt ab von |
|---|---|---|---|---|
| 0 | Konzept ins Repository | S | **Vor Launch** | – |
| 1 | Fundament: Schriften, Theme, Rollen, CSP | M | **Vor** | 0 |
| 2 | Arbeitsfläche | M | **Vor** | 1 |
| 3 | Typografische Bausteine: Status, Register, Notiz, Marke, Toast | M | **Vor** | 1 |
| 4 | Landing im neuen Stil (alle Seitenarten) | M | **Vor** | 1 |
| 5 | Bewegung, Grundlagen | S | **Vor** | 1, 3 |
| 6 | Layout-Bausteine (Wireframe-Schritt 5) | M | **Vor** | 3 |
| 7 | Listen auf die Vorlage (Wireframe 6) | M | **Vor** | 6 |
| 8 | Einstellungen (Wireframe 7) | M | **Vor** | 6 |
| 9 | Schritt-Leiste und Kopf (Wireframe 9) | M | **Vor** | 3, 6 |
| 10 | Ergebnisseite (Wireframe 8) | M–L | **Vor** | 6, 9 |
| 11 | Landing-Screenshots und Marken-Bilder neu | S | **Vor**, nach dem letzten UI-Schritt | 2–10 |
| 12 | Durchsicht vor dem Launch | S | **Vor**, zuletzt | alle |
| 12a | Gast-Demo: Leiste und Beispiele ohne Konto ✅ | M | **Vor** | 9, 10, 12 |
| 13 | Training als Wizard (Wireframe 10) ✅ | M–L | Nach | 6, 9 |
| 14 | Bewegung, Ablauf ✅ | M | Nach | 9, 10 |
| 15 | Fläche in Bewegung ✅ | M | Nach | 2 |
| 16 | Telefon-Editor (Wireframe 12) ✅ | M–L | Nach | 2 |
| 17 | Preise aus einer Quelle (Wireframe 13), Wording-Rest (Wireframe 11) | M | Nach | 8 |

**Wenn die Zeit knapp wird:** Die Schritte 1–5 und 11 ergeben schon einen launchfähigen Stand (die
heutige Struktur im neuen Stil). 6–8 sind Phase 2 und liefern das einheitliche Gerüst. 9 und 10
machen den Weg sichtbar; sie sind das, was „mehr Flow“ strukturell einlöst, und sollten vor dem
Launch kommen, wenn es irgend geht. Fällt 10 heraus, bleibt das Ergebnis vorerst im Drawer (im
neuen Stil) und Schritt 9 verlinkt „Ergebnisse“ auf `/runs`.

---

## 0 · Konzept ins Repository

**Ziel:** Das Konzept ist die Referenz, auf die sich alle folgenden PRs berufen.

**Dateien:** `docs/design/design-concept.md` (dieses Konzept), `docs/design/design-concept.html`,
`docs/design/implementation-plan.md`, ausgewählte Bilder nach `docs/design/images/` (mindestens
`09`, `10`, `11`, `13`–`16`, `19`–`22`, als WebP verkleinert), `docs/design/README.md` (zwei
Zeilen dazu), `CLAUDE.md` (im Abschnitt „UI and design“ neben dem Wireframe auch das Konzept
nennen).

**Akzeptanz:** Die Verweise in `README.md` stimmen; keine Datei über 500 KB; kein Produktcode
geändert.

✅ erledigt (dieser PR): alle 23 Bilder als WebP (1500 px breit); `design-concept.html` lädt sie
aus `images/` statt sie einzubetten.

---

## 1 · Fundament: Schriften, Theme, Rollen, CSP — **vor Launch**

**Ziel:** Mit einem PR wechselt die ganze App Farbe, Schrift, Rundung und Tiefe. Noch keine
Änderung an Aufbau oder Komponenten.

**Dateien**

- `frontend/src/fonts/inter-var-latin.woff2`, `fraunces-display-500-latin.woff2`,
  `jetbrains-mono-var-latin.woff2` (aus `fonts/` des Konzepts), `frontend/scripts/fontbuild.py`
  (aus `fonts/fontbuild.py`, mit einem Satz in `docs/` wie man sie neu erzeugt).
- `frontend/src/theme.ts`: Konzept 3.9 (Paletten `stone` und `ink`, `primaryShade`, `black`,
  `radius`, `shadows`, `headings`, `other`, `cssVariablesResolver` mit den Rollen `--bd-*`,
  `DIMMED_*`, `ANCHOR_DARK`, neue Karte `DARK_INK`, Komponenten-Standards für Paper, Card, Title,
  Menu, Popover, Tooltip, SegmentedControl, Modal, Drawer, ActionIcon, Button-Klasse).
  **Noch nicht** in diesem PR: Badge-, Tabs- und Alert-Standards (Schritt 3).
- `frontend/src/global.css`: `@font-face` (drei Schriften, `font-display: swap`, Ersatzschriften
  mit `size-adjust`), `body { background-color: var(--bd-bg) }`, Regeln für `.bd-button`, Felder
  (`--input-bd`, Fokus-Hof), Checkbox/Radio, Paper mit Rand (Schatten 1), Menü/Popover
  (Innenabstand 6, Einträge Radius 8), Drawer (Innenkante Radius 24), Notification, ScrollArea,
  Schleier (`--overlay-bg: var(--bd-scrim)`), vorläufig `.mantine-Title-root[data-order='1'],
  [data-order='2']` in der Display-Schrift; die festen Werte unter `.prerendered` (Linie
  `#e9e5dc`, Radius 16). Vorlage: `prototype/new-files/src/atelier.css`, Abschnitte fonts, page,
  buttons, fields, surfaces, app shell.
- `frontend/nginx.conf`: an den drei CSP-Stellen der Landing (`location = /`, `location = /de/`,
  Inhaltsseiten) `font-src 'self'` ergänzen. `frontend/landing/landing.test.ts`: die erwartete
  CSP-Zeichenkette (um Zeile 1137) anpassen.
- `frontend/src/components/charts/colors.ts` und `colors.test.ts`: dunkle Diagrammfläche
  `#191923` statt `#242424`; Test laufen lassen, Werte nur ändern, wo er es verlangt.
- `frontend/index.html`: falls ein `theme-color` gesetzt ist, auf `#faf8f4` / `#111119`.
- `NOTICE`: Inter, Fraunces, JetBrains Mono (SIL Open Font License 1.1) mit Urheber.
- `docs/accessibility.md`: Abschnitt Kontrast mit den neuen Werten (Konzept 9).
- `docs/design/wireframe.md`: 5.3 (Rollen-Werte), 5.4 (Radius), 5.5 (Schatten), 5.6 (Theme).

**Vorgehen, Stolpersteine**

- Mantine setzt Farben einer Variante als Inline-Variablen am Element (`--button-bg` …). Regeln in
  CSS-Dateien, die solche Variablen ändern sollen, greifen nicht; dafür `vars` oder `classNames`
  im Theme nehmen und echte Eigenschaften setzen.
- `--input-bd` braucht `[data-mantine-color-scheme] .mantine-Input-wrapper[data-variant='default']`
  (Mantines eigene Regel hat diese Spezifität).
- `--mantine-color-body` bleibt die Fläche (weiß / `dark-7`); nur `body` bekommt Papier. Prüfen,
  wo die App `var(--mantine-color-body)` als „Seite“ meint (Skip-Link, Ringe um Ports): dort
  bleibt es richtig oder wird `var(--bd-bg)`.
- `variant="light"` an Buttons bleibt in diesem PR, sieht aber durch `brick-light` `#eeedff`
  ruhiger aus.
- Schriften: Die App lädt sie aus `src/fonts` (Vite hasht sie nach `/assets/`). Die Landing
  bekommt sie in Schritt 4; bis dahin fällt sie auf die Systemschrift zurück wie heute.

**Akzeptanz**

- Auf einem Rechner **ohne** installiertes Inter (Font-Ordner prüfen oder Schrift in den
  DevTools ansehen) zeigt die App Inter und Fraunces; im Netzwerk-Tab drei Anfragen an
  `/assets/*.woff2`, keine an fremde Hosts.
- Seite `#faf8f4`, Karten weiß, Text `#1c1b2e`; dunkel `#111119` / `#191923`.
- Buttons Radius 10, Karten 16, Dialoge 24; Feldrand `#8f8a80`.
- `npm test` grün; `axe-smoke` EN + DE, hell + dunkel ohne schwere Befunde.
- `curl -I` auf `/` (nginx-Build) zeigt `font-src 'self'` in der CSP.
- Keine Layout-Sprünge: die Höhen von Kopf, Leisten und Feldern sind unverändert.

**Bilder:** Editor, Daten, Meine Netze, Trainings, Konto, Anmelden, Preise, je 1280 und 390, hell;
Editor und Konto dunkel; vorher/nachher.

✅ erledigt (dieser PR). Anders als oben: Die App lädt keine Schrift vorab (der Build-Check in
`landing.test.ts` nimmt `index.html` unverarbeitet als `app.html`; die Ersatzschriften mit Inters
Metriken halten den Tausch ruhig); die zwei Preloads kommen mit Schritt 4 auf die Landing. Der
Innenabstand 6 gilt nur für Menüs, nicht für Popover mit Text oder Formular (`InfoHint`,
Budget, Freigabe-Regeln). Die Scrollleisten bleiben, wie Mantine sie zeichnet; der farbige Balken
der Benachrichtigungen bleibt, bis Schritt 3 ihnen ein Zeichen gibt. Dialog-Titel in der
Display-Schrift (Konzept 4.10) hat noch keinen Schritt: mit `EmptyState` in Schritt 6.

---

## 2 · Arbeitsfläche — **vor Launch**

**Ziel:** Der meistgesehene Bildschirm im neuen Stil (Konzept 6).

**Dateien**

- `src/builder/LayerNode.module.css`: Karte (Radius 14, Schatten 2/3), Kopf ohne Tönung und Linie,
  Brick-Marke 14 × 9, Zusammenfassung eingerückt, Form als Chip, Ports als Ringe, Auswahl- und
  Fehlerring. `LayerNode.tsx` nur, falls eine Klasse fehlt.
- `src/builder/Palette.module.css`: Liste ohne Rahmen, Marke wie am Knoten, Hover-Fläche.
- `src/builder/flow.ts`: `EDGE_DEFAULTS` mit `pathOptions: { borderRadius: 18 }`, Pfeil 14 px in
  `var(--bd-edge)`; die drei Sonder-Verbindungen behalten Muster und Farbe.
- `src/global.css` (Abschnitt `.react-flow`): Hintergrund `--bd-sunk`, Punktfarbe,
  `--xy-edge-stroke`, Minimap (Radius 14, Haarlinie, Schatten 2, Knoten 55 %), Zoom-Insel.
- `src/builder/BuilderPage.tsx`, neu `Builder.module.css`: Container auf vertiefter Fläche,
  Palette und Eigenschaften als schwebende Karten (10 px Abstand, Radius 16, Schatten 2) statt
  `borderRight`/`borderLeft`.
- `src/builder/Toolbar.tsx`, `Toolbar.module.css`: schwebende Leiste, eine Zeile; Share, Datei,
  Speichern, Code, Export als `subtle`/`gray` ohne Rahmen; Trenner vor „Trainieren“. Die
  Container-Queries bleiben.
- `src/builder/NetworkViewer.tsx` (geteilte Netze) und `src/explain` (Datenfluss-Tour): dieselben
  Klassen, prüfen.
- Tests: `Toolbar.test.tsx`, `BuilderPage.test.tsx`, `Palette.test.tsx` anpassen, wo sie
  Varianten oder Klassen prüfen.
- `docs/design/wireframe.md` 2.3: Panels schweben (Abweichung 7).

**Vorgehen:** Vorlage sind die gleichnamigen Dateien im Patch. Knotenbreite (220 px) und
Rastermaße des Auto-Layouts nicht ändern, sonst verschieben sich gespeicherte Netze. Der
Inspektor: Kennwerte als ruhige Zeile statt zweier Kästen, Hinweise bleiben `Alert` (wird in
Schritt 3 zur Notiz).

**Akzeptanz**

- Im Editor gibt es außer Feldern keine umrandeten Kästen mehr: Palette ohne Rahmen, Symbol-Buttons
  ohne Rahmen, keine durchgehenden Trennlinien zwischen Fläche und Panels.
- Werkzeugleiste bei 1280 px in **einer** Zeile; genau ein gefüllter Button.
- Verbindungen mit runden Ecken, 1,75 px, Kontrast zur Fläche ≥ 3:1 (hell 3,1, dunkel 3,9).
- Auswahl, Fehler und Fremd-Auswahl sind unterscheidbar (Bild mit allen drei).
- Tastatur: Fokus auf Knoten, Verbindungen und Zoom-Knöpfen sichtbar wie heute.
- Leistung: Beispiel „U-Net“ (größtes) lässt sich bei 4-facher CPU-Drosselung ohne Ruckeln ziehen;
  sonst Knoten-Schatten auf Stufe 1.
- `npm test`, `axe-smoke` (Editor, eingeloggt) grün.

**Bilder:** Editor mit CNN (nichts gewählt, Schicht gewählt, Schicht mit Fehler), 1280 hell und
dunkel, 390 hell; geteiltes Netz (`/share/…`); vorher/nachher.

✅ erledigt (dieser PR). Anders als oben oder zusätzlich:

- **Eine Zeile bei 1280 px, obwohl der Netzname noch in der Leiste steht** (er wandert erst mit
  Schritt 9 in den Kopf; ihn per CSS auszublenden schließt Anhang B aus): Das Namensfeld ist
  160 px breit, und wo Name, Status und alle Symbole nicht nebeneinander passen (Leiste unter
  49 rem, z. B. 1280 px mit beiden Panels), wandern „Teilen“, „Speichern“ und „.py exportieren“
  ins Menü „Datei“ (das ⋯ aus Wireframe 2.3); „Code“ bleibt sichtbar. Dafür öffnet das Menü in
  der Leiste statt im Portal, damit dieselben Container Queries über Leiste und Menü entscheiden.
  „.py exportieren“ wird schon unter 56 rem zum Symbol (vorher 45 rem). Auf dem Telefon bleibt
  alles wie bisher. Gemessen: 1024, 1100, 1280, 1440, 1600 und 1920 px, EN und DE, je eine
  Zeile; mit Live-Status und Avataren bricht die Leiste wie vorgesehen um.
- Aus Konzept 7.3 schon hier: Ports wachsen beim Verbinden (`connectingfrom`/`connectingto`)
  wie beim Hover, und die entstehende Verbindung ist gestrichelt in Akzent. Hof für passende
  und 40 % für unpassende Ports, die sich zeichnende Linie und das Greifen bleiben Schritt 15.
- Weil jetzt alle Ports Ringe sind, haben die Ports für Modelle in einem Ensemble einen Punkt
  im Ring; die Kernel-Raute bleibt.
- Gewählte und überfahrene Verbindungen (und die entstehende) in der Farbe der Auswahl
  (`--app-focus-ring`, wie der Ring einer gewählten Schicht) statt im Akzent: hell dasselbe
  `brick-6`, dunkel `brick-3`, weil `brick-5` auf der dunklen Fläche nur 2,9:1 hat (so 5,8:1).
- Hover hebt den Knoten mit einer zweiten Schatten-Ebene, die per `opacity` einblendet
  (Konzept 7.1). Ab 150 Knoten (`CROWDED_NODES` in `flow.ts`) bekommt die Fläche
  `data-crowded` und die Knoten Schatten 1. Messung mit 4-facher CPU-Drosselung (Headless
  Chromium ohne GPU, U-Net vergrößert): Verschieben der Fläche vorher und nachher um 50 Bilder/s,
  Ziehen einer Schicht vorher und nachher um 15–18 Bilder/s. Das Ziehen kostet JavaScript, nicht
  die Schatten; es bleibt ein Thema für Schritt 15.
- Versionen und Kommentare (`collab/`) liegen auf breiten Bildschirmen als Karte genau über
  der Karte der Eigenschaften; ihre zwei Knöpfe, „Wie die Daten fließen“ und „Eigenschaften“ im
  geteilten Netz sind Inseln wie der Zoom. Die Register im Panel bleiben bis Schritt 3.
- Inspektor: Kennwerte (auch die des ganzen Netzes) zwischen zwei Haarlinien statt in Kästen;
  der Hinweis zu den Trainingsdaten am Input ist eine vertiefte Fläche statt eines umrandeten
  Kastens. Der Status in der Leiste und die `Alert`s bleiben bis Schritt 3.
- Telefon: Die Leiste „Trainieren“ unter der Fläche schwebt ebenfalls. Die Schrift der Knoten
  bleibt auf dem Telefon so klein wie vorher (`fitView` zoomt auf etwa 0,37); lesbar wird sie
  mit dem senkrechten Layout aus Schritt 16.

---

## 3 · Typografische Bausteine — **vor Launch**

**Ziel:** Status, Register, Notiz, Marke und Toast in der neuen Sprache (Konzept 4.3–4.6), überall.

**Dateien**

- Neu `src/components/status/StatusGlyph.tsx` (SVG 16 px: `waiting`, `running` mit `progress`,
  `done`, `failed`, `stopped`, `info`, `warning`), `StatusLabel.tsx`, `Status.module.css`, Tests
  (Formen unterscheidbar, Text vorhanden, `aria-hidden` am Zeichen).
- Status-Badges ersetzen: `src/experiments/RunsPage.tsx`, `src/training/RunView.tsx`,
  `HistoryView.tsx`, `TrainingDrawer.tsx`, `src/builder/Toolbar.tsx` (`Status`),
  `src/builder/TrainButton.tsx`, `src/data/pipeline/*` („OK“ der Schritte), `src/data/readiness/*`,
  `src/activity/AgentActivityPage.tsx`, `src/approvals/*`. Suchen nach `<Badge` mit
  `color="green|red|blue|yellow"` (12 Stellen) und nach Status-Texten.
- `src/theme.ts`: `Badge`-Standard = Marke (`tt: 'none'`, `variant: 'outline'`, `color: 'gray'`,
  `radius: 'xs'`); `Tabs.extend({ classNames })`; `Alert.extend({ classNames })`;
  `Notification`-Stil.
- Neu `src/components/theme/Tabs.module.css` (Register), `Note.module.css` (Notiz),
  `Notification.module.css`.
- Kennwert-Badges werden Text: `src/pages/ProjectsPage.tsx` („5 SCHICHTEN“, „Geteilt“), weitere
  `variant="light"`-Badges durchgehen (41 Dateien nutzen `Badge`).
- `src/data/table/DataTable.module.css`: Train/Val/Test als Schrift ohne Fläche; senkrechte Linien
  entfallen.
- `Alert`s durchgehen (58 Dateien): wo sinnvoll ein `title` als Leitwort ergänzen (EN und DE in
  `i18n/locales`), Fehler behalten `role="alert"`.
- Panel-Tabs, die Ansichten innerhalb eines Panels schalten, auf `SegmentedControl` umstellen, wo
  es heute `Tabs` sind (9 Dateien mit `Tabs` prüfen; Seiten-Tabs bleiben `Tabs` = Register).
- `docs/design/wireframe.md`: 4.3, 4.4, 4.7, 5.3 („Dunkel“), 5.6 (Abweichungen 1–3, 8).

**Akzeptanz**

- Kein getönter Pillen-Badge mehr für Status; jede Statusanzeige hat Zeichen **und** Wort.
- In Graustufen (DevTools, „Achromatopsie“) sind Wartet, Läuft, Fertig, Fehlgeschlagen, Gestoppt
  unterscheidbar.
- Register: Linie über der Reihe, aktiver Eintrag mit 2-px-Strich in Textfarbe, keine Symbole,
  Zähler als Hochzahl; Tastatur (Pfeile) wie vorher.
- Notiz: keine Fläche, zwei Haarlinien, Leitwort in Fraunces; Fehler-Notiz mit Sekundär-Button.
- Keine Versalien außer in der Rolle „overline“.
- `npm test`, `axe-smoke` grün; der i18n-Test kennt die neuen Schlüssel.

**Bilder:** Trainings-Liste, Ergebnis im Drawer, Daten-Aufbereitung (Tabelle + Schritte +
Bereitschaft), Editor-Leiste, Konto; 1280 hell/dunkel, 390 hell, EN und DE; dazu das
Vergleichsbild `11b` als Maßstab.

✅ erledigt (dieser PR). `StatusGlyph`/`StatusLabel` in `src/components/status/`, die Module der
Theme-Komponenten (`Tag`, `Tabs`, `Note`, `Notification`) in `src/components/theme/`. Alle
getönten und gefüllten `Badge`s sind ersetzt: Zustände durch `StatusLabel` (auch „Bestätigt“,
Zwei-Faktor, Abo-Status, abgelaufene Token, richtige/falsche Klasse in den Erklärungen, Live,
Freigaben), Kennwerte durch Text, Zähler durch Zahlen in Akzent-Text, der Rest ist die Marke.
Die Notiz bekommt ihren Fehler-Stil über `classNames` aus `color="red"`, der Toast sein Zeichen
aus der Farbe (CSS-Maske je Ton, keine Änderung an den 95 Aufrufen). Jede `Alert` trägt ein
`StatusGlyph` statt eines Tabler-Symbols; Leitwörter neu nur an vier Stellen (Netz bereit / noch
nicht bereit im Editor, Training fertig / gestoppt), die übrigen hatten schon einen `title`.
Segment statt Tabs: Versionen · Kommentare, die Diagramme im Vergleich, die MCP-Clients.
Register bleiben: Trainings-Panel, Datenseite, Meine Netze, Erklären, Teilen, Datei importieren
(Abschnitte eines Dialogs, nicht Ansichten eines Panels). Die Bereitschaft der Aufbereitung
zeigt ihre Probleme, Warnungen und Vorschläge als Notiz-Zeilen. Noch nicht: die Aktionen in den
übrigen Notizen (viele noch `light`-Buttons, mit den Buttons insgesamt), die getönten Symbol-
Scheiben der Agenten-Aktivität (✅ mit Schritt 7; Fehler zeigen schon das Zeichen), Abschnitts-Titel in
Versalien (Aufbereitungen, Tage der Versionen, Abschnitte im Trainings-Panel; sie spielen die
Rolle „overline“), der Leerzustand (Schritt 6).

---

## 4 · Landing im neuen Stil — **vor Launch**

**Ziel:** Alle vorgerenderten Seiten aus denselben Werten wie die App (Konzept 11). Inhalt und
HTML bleiben, bis auf die genannten Stellen. Kein JavaScript für Inhalt, strenge CSP.

**Dateien**

- `frontend/landing/landing.css`: die Variablen in `:root` und im dunklen Block ersetzen
  (Konzept 3.10); Überschriften in `--display`; Buttons; Kopf (klebend, deckend); Hero
  zweispaltig ab 68 rem; Fakten als Zeilen mit Ring-Haken; Abschnitte ohne Trennlinie, im Wechsel
  Papier/Weiß; `.steps`-Ziffern; `.checks`-Marke; `.discount` als Notiz; `.plan-card`,
  `.table`, `.cards li`, `.facts-list`, `.diagram`, `pre.*`, `.toc h2`, `.frame img`,
  `.shot img`; Fuß. Vorlage: die beiden Blöcke am Ende von `landing.css` im Patch; im Ziel
  **an Ort und Stelle** ersetzen, nicht anhängen.
- `frontend/landing/plugin.ts`: Schriftdateien wie Bilder als gehashte Assets ausgeben
  (Build) bzw. unter `/@landing/` ausliefern (Entwicklung), `@font-face` mit diesen URLs vor das
  Stylesheet setzen; `minifyCss` darf `url()` nicht beschädigen (Test dazu).
- `frontend/landing/layout.ts`: `<link rel="preload" as="font" type="font/woff2" crossorigin>` für
  Inter und Fraunces; Kopf und Fuß bleiben im Aufbau.
- `frontend/landing/examples/diagram.ts`: das SVG der Beispiel-Seiten im Stil der neuen Knoten
  (Karte mit Radius, Brick-Marke statt Farbkante, Form in Mono, Verbindungen 1,5 px mit runden
  Ecken); Farben als Klassen, die `landing.css` füllt (kein `style=`).
- `frontend/landing/guideArt.ts`: Zeichnungen der Anleitungen mit den Rollenfarben.
- `frontend/landing/check.ts`, `landing.test.ts`: neue Assets, Preload, CSP mit `font-src`
  (aus Schritt 1) prüfen.
- Optional im selben PR, sonst später: `content/en.ts`, `content/de.ts` Lead des Hero auf zwei
  Sätze kürzen (entschieden, Konzept 15.2).

**Seiten, die geprüft werden** (alle EN und DE): Startseite; Beispiele-Übersicht und zwei
Beispiele (ein neuronales, ein klassisches); Anleitungen-Übersicht und zwei Anleitungen; Agents;
Lehre; Datenschutz in der Lehre; Über; Sicherheit; Preise (DE); Angebote; dazu die App-Seiten mit
vorgerendertem Text ohne JavaScript (`/pricing`, `/imprint`) und 404.

**Akzeptanz**

- `npm run build` läuft durch (`check.ts` bricht bei kaputten Seiten ab); `landing.test.ts` grün.
- Keine `style=`-Attribute, kein neues `<script>` in den erzeugten Seiten; der Hash des
  Inline-Skripts in `nginx.conf` ist unverändert.
- Mit der Produktions-CSP (nginx-Container oder `vite preview` plus Header) laden die Schriften;
  die Konsole zeigt keine CSP-Verletzung.
- Hero bei 1280 × 900: Überschrift zweizeilig, Produktbild im ersten Bildschirm sichtbar; bei
  390 px einspaltig ohne waagerechtes Scrollen.
- Lighthouse (mobil) auf `/` und `/de/`: Performance und Barrierefreiheit nicht schlechter als
  vorher; CLS < 0,05 (Ersatzschrift-Metriken).
- Ohne JavaScript sind alle Inhalte lesbar (wie heute).
- Dunkel (`prefers-color-scheme: dark`): alle Seitenarten geprüft.

**Bilder:** je Seitenart ein Bild 1280 und 390, EN oder DE im Wechsel, Startseite beide; dunkel:
Startseite, ein Beispiel, eine Anleitung. Maßstab: `12` und `22`.

✅ erledigt (dieser PR), mit dem Lead auf zwei Sätze. Anders als oben oder zusätzlich:

- **Schriften:** `landing.css` nennt die Dateien aus `src/fonts/` in `url('…woff2')`;
  `plugin.ts` (`landingCss`) setzt die Adressen ein, im Build dieselben gehashten Dateien wie die
  der App (Vite legt sie nur einmal ab), in der Entwicklung unter `/@landing/`. Die
  `@font-face`-Regeln stehen also in `landing.css` statt vor dem Stylesheet. `check.ts` prüft
  die beiden Preloads jeder Seite und dass jede Datei, die das Stylesheet nennt, im Build liegt.
- **Hero:** ein Raster mit leeren Zeilen über und unter dem Text, damit der Text neben dem Bild
  mittig steht und das Bild die Zeilen nicht auseinanderzieht. Die Fakten tragen das Zeichen
  „Fertig“ der App (Ring mit Haken) als SVG im HTML.
- **Diagramm:** Brick-Marke (Raute bei Kernels), Form in einem Chip, dessen Breite aus der
  festen Zeichenbreite von JetBrains Mono kommt; Verbindungen als Stufe mit runden Ecken
  (`roundedPath`) statt als Kurve, 1,5 px, Pfeil in derselben Farbe; vertiefte Fläche mit
  Punktraster wie die Arbeitsfläche. Damit der Name neben die Marke passt, ist er 12,4 px statt
  13,6 px und bricht ab 15 Zeichen um.
- Was das Konzept offenlässt, steht in `wireframe.md` 5.6 (Kopf klebt erst ab 54 rem, Abschnitte
  der Inhaltsseiten ohne Linien, Karten als ein Link, Tabellenköpfe in „meta“, Prompts der
  Agenten-Seite in einer vertieften Fläche, vertieft dunkel `#0c0c13`).
- **Zeichensprache aus Schritt 3** (auf Alexanders Wunsch im selben PR, `wireframe.md` 5.6):
  `frontend/landing/signs.ts` schreibt Zeichen, Notiz und Marke als HTML mit den Formen von
  `StatusGlyph`. Ring mit Haken vor den Fakten des Hero und vor allem, was ein Tarif enthält;
  Notizen mit Leitwort für Rabatt, die Herkunft der Beispiel-Seiten, das Drucken des Preisblatts
  und die Rechtstexte ohne JavaScript (neue Leitwörter EN und DE in `content/common.ts`); Marken
  für das Thema einer Anleitung und „Empfohlen“; die Zeile über Seitentiteln als gedämpfte
  Meta-Zeile. Tabs gibt es auf der Landing nicht.
- App-Seiten mit vorgerendertem Text: ohne JavaScript Titel, Preise und Leitwörter in Fraunces,
  „Empfohlen“ als Marke, der empfohlene Tarif mit dem Auswahlring (`global.css`,
  `.prerendered`). Mit JavaScript zeigen `/pricing`, die Rechtstexte und 404 die App; an ihnen
  ändert dieser Schritt nichts.
- **Gemessen:** `npm test`, `npm run build`; axe-core (WCAG 2.0–2.2 A/AA) auf 19 Seiten
  (Startseite, Beispiele, zwei Beispiele, Anleitungen, zwei Anleitungen, Agents, Lehre, Über,
  Sicherheit, Preise, Angebote; EN und DE), hell und dunkel: kein Befund. Mit der CSP aus
  `nginx.conf` laden die Schriften, keine Verletzung. Laden über ein langsames Netz (1,6 Mbit/s,
  150 ms, CPU × 4), Playwright statt Lighthouse (nicht installiert): CLS auf `/` und `/de/`
  0 auf dem Telefon, höchstens 0,042 bei 1280 px (Schriftwechsel im Hero); LCP rund 0,2 s
  (Telefon) bis 0,7 s (1280 px) später als vorher, weil die zwei Schriften (67 KB) jetzt
  mitkommen.
- **Noch nicht:** das Einblenden der Abschnitte beim Scrollen (Konzept 11.5, optional), die
  Produktbilder (Schritt 11).

---

## 5 · Bewegung, Grundlagen — **vor Launch**

**Ziel:** Die kleinen Antworten überall gleich (Konzept 7.1, 7.3 obere Hälfte).

**Dateien:** `src/theme.ts` (`transitionProps` für Modal, Drawer, Menu, Popover, Tooltip;
Notifications-Dauer), `src/global.css` (Hover/Druck der Buttons, anklickbare Karten, Zeilen;
Register-Strich), `src/App.tsx` (Notifications-Position und Dauer), `docs/design/wireframe.md`
(neuer Unterabschnitt „Bewegung“ mit den Tokens).

**Akzeptanz**

- Dauer und Kurven nur aus den Tokens `--bd-t*`, `--bd-ease*`; `grep` findet keine festen
  `ms`-Werte in neuem CSS.
- Animiert werden nur `transform` und `opacity` (Ausnahme: `background-color`, `box-shadow` beim
  Zustandswechsel von Buttons, 120 ms).
- Mit „Bewegung reduzieren“ im System: keine Bewegung, alle Zustände weiter erkennbar.
- Drawer kommt 24 px von der Seite (nicht über die volle Breite), Schleier 32 %.

**Bilder:** kurze Bildfolge (3 Bilder) Drawer öffnen, Menü öffnen; ein Bild mit reduzierter
Bewegung. Maßstab: `20`, `21`.

✅ erledigt (dieser PR). Anders als oben oder zusätzlich:

- Die Werte stehen einmal in `src/motion.ts` (Zahlen für Mantine, Kurven, die Übergänge
  `growIn` und `slideIn`); `theme.ts` legt daraus die CSS-Variablen an. Menü und Popover wachsen
  aus der Seite bzw. Ecke ihres Auslösers (`transform-origin` aus Mantines `data-position`),
  nicht fest aus „top-right“. Alles verlässt den Bildschirm mit `--bd-ease-in` in 0,7 der Zeit.
- Drawer: eine eigene Transition mit `--bd-drawer-from` je Seite (24 px; unten das Sheet 100 %),
  auch für `Drawer.Root` (Trainings-Panel, eigener Theme-Eintrag `DrawerRoot`).
- Was erst beim Öffnen eingehängt wird (Trainings-Panel beim ersten Mal, Code-Dialog, Teilen,
  Tarif-, Zwei-Faktor-, Versions-Dialoge), erschien bisher ohne Übergang; `useOpenedAfterMount`
  öffnet sie einen Effekt-Durchgang später, damit sie hereinkommen. Ihr Schließen bleibt ein
  Schnitt, solange die Eltern sie beim Schließen entfernen.
- Toast: `@mantine/notifications` schiebt seine Toasts mit federnder Kurve über die ganze Breite
  herein und faltet ihre Höhe weg, in Inline-Styles; drei `!important` in
  `Notification.module.css` halten sie am Ort (nur noch das Wischen verschiebt), die 8 px Anstieg
  sind die eigene Eigenschaft `translate`. Ort: unten rechts (entschieden: so bleibt „Trainieren“ frei), Telefon unten.
- Register: der Strich ist ein eigenes Element (`RegisterList` statt `Tabs.List` in den sechs
  Registern), das per `transform` gleitet; der neue Abschnitt blendet ein, aber erst nach dem
  ersten Wechsel (nichts bewegt sich beim Laden). Ohne `RegisterList` bleibt der feste Strich.
- Vorgezogen aus Schritt 14: der Fortschrittsbogen wächst je Epoche (320 ms,
  `stroke-dashoffset`); die Ausnahme von „nur transform und opacity“ ist ein Bogen von 16 px.
- Anklickbare Karte: die Klasse `.bd-card-action` (Hover −2 px, Schatten 3, Akzent-Linie), heute
  an den Beispielen im leeren Editor; die Netz-Karten bekommen sie mit Schritt 7 (✅).
- Zeilen von Menüs und Tabellen nehmen ihre Hover-Fläche in 120 ms (wie die Palette); bestehende
  Übergänge in den Modulen (Auswahl-Karten, Aufbereitung, Tour, Aktivität) laufen auf den Tokens.
  Feste Zeiten bleiben nur, wo sie keine Übergänge sind: eine Umdrehung des Lade-Rings (1,1 s),
  das Nachleuchten neuer Einträge der Aktivität (2,4 s, eine Farbe) und eine Wartezeit (250 ms).
- Segment: der Daumen gleitet mit `--bd-ease-inout` (200 ms).
- Noch nicht: Kennzahl zählt hoch, Erfolg, Schritt-Marke, Wizard (Schritt 14, ✅), die Fläche (Schritt 15), `Collapse` (Mantine animiert dort noch die Höhe; Konzept 7.2
  „Höhe springt“), Fehler-Toasts, die stehen bleiben (Wireframe 4.4).

---

## 6 · Layout-Bausteine (Wireframe-Schritt 5) — **vor Launch**

**Ziel:** `PageShell`, `PageHeader`, `SectionCard`, `EmptyState`, `ActionBar` einmal, im neuen
Stil (Konzept 5.2). Noch keine Seite umgebaut.

**Dateien:** neu `src/components/layout/PageShell.tsx`, `PageHeader.tsx`, `SectionCard.tsx`,
`EmptyState.tsx` (mit der Strichzeichnung als Inline-SVG), `ActionBar.tsx`, je ein
`*.module.css`, `index.ts`, Tests (Rollen, Überschriften-Ebene, eine Hauptaktion, axe);
`src/theme.ts` (`other`), `src/global.css` (`--app-page-pad`, `--app-header-gap`,
`--app-float`); eine Demo-Route nur in der Entwicklung (`/__layout`), die alle Bausteine zeigt.
`docs/design/wireframe.md`: Schritt 5 abhaken.

**Akzeptanz**

- `PageHeader` rendert genau eine `h1` in der Display-Schrift; die vorläufige Regel für
  `[data-order='2']` aus Schritt 1 ist noch da, bis Schritt 7/8 die Seiten umstellen.
- `ActionBar sticky` schwebt auf 390 px über dem unteren Rand, überdeckt keinen Inhalt (die Seite
  bekommt unten Platz), hält `env(safe-area-inset-bottom)` ein.
- `EmptyState`: Titel, Satz, eine Aktion; die Zeichnung ist `aria-hidden`.
- Die Demo-Route besteht axe.

**Bilder:** die Demo-Route 1280 und 390, hell und dunkel. Maßstab: `10` (unten rechts), `16`.

✅ erledigt (dieser PR). Anders als oben oder zusätzlich:

- **Dialog-Titel in der Display-Schrift** (Konzept 4.10, aus Schritt 1 hierher verschoben): das
  Theme gibt jedem `Modal` (und damit jeder Bestätigung von `@mantine/modals`) den Titel in
  Fraunces 22 px (`components/theme/Dialog.module.css`). „Zu einem Ensemble kombinieren“ verliert
  das Symbol neben dem Titel; in der Vorschau einer Version bleiben Datum und Marke in Inter.
  Dabei gefunden: rote Buttons (Löschen bestätigen) hatten im Dunkeln Mantines red-5 mit
  2,8:1; sie sind jetzt wie im Hellen red-8.
- `PageShell` lässt oben auf dem Telefon 20 statt 32 px (der Kopf ist dort schon nah); den Platz
  für eine schwebende `ActionBar` findet es über `:has([data-action-bar='sticky'])`.
- `PageHeader` legt seine Hauptaktion auf dem Telefon selbst in eine schwebende `ActionBar`
  (Wireframe 2.1, „Hauptaktion in der Aktionsleiste“); eine Seite mit eigener `ActionBar` gibt
  dem Kopf keine.
- `ActionBar` nimmt Aktionen als Daten (`PageAction`), damit dieselbe Aktion Button, Symbol-
  Button oder Eintrag im ⋯ sein kann. Auf dem Telefon ist jede Leiste einzeilig (Primär füllt
  die Breite, höchstens zwei Symbol-Buttons), `sticky` schwebt zusätzlich. Schatten Stufe 2
  wie in Konzept 3.6 und Wireframe 5.5 (die Tabelle in Konzept 5.2 nennt 3). Das ⋯ hat keinen
  Fokus-Platzhalter von Mantine (axe: `aria-required-children`, sobald ein Menü offen ist), und
  „Löschen“ steht in der Textfarbe der Fehler statt in red-6 (3,3:1 auf Weiß). Beides gilt für
  die übrigen Menüs der App noch nicht (`Menu.Item color="red"`): ein Punkt für Schritt 12.
- `SectionCard` und `EmptyState` setzen ihre Überschriften als `h2`/`h3` selbst, nicht über
  `Title`; so greift die vorläufige Regel für `[data-order='2']` (bleibt bis 7/8) nicht.
- Neu in `global.css`: `--app-section-gap`, `--app-action-bar-h` und die Öffnung
  `--app-bottom-nav-h` für Schritt 9. Der Editor nimmt seinen Abstand zum Rand jetzt aus
  `--app-float` (gleiche Pixel). `theme.ts`: `PAGE_WIDTHS` und `other.pageWidths`.
- `/__layout` (nur mit `npm run dev`; der Build lässt die Seite weg) zeigt alle Bausteine und
  schaltet zwischen den vier Vorlagen um; `axe-smoke` prüft sie mit. Die Beispieltexte stehen
  in der Seite selbst, nicht in den Übersetzungen.

---

## 7 · Listen auf die Vorlage (Wireframe-Schritt 6) — **vor Launch**

**Ziel:** Meine Netze (`/networks`), Trainings, Agenten-Aktivität auf der Listen-Vorlage
(Konzept 5.3).

**Dateien:** `src/pages/ProjectsPage.tsx` (→ `NetworksPage`, Route `/networks`, Redirect von
`/projects` in `App.tsx`), neu `src/components/NetworkPreview.tsx` (kleine Vorschau aus dem
Graphen: Plättchen und Linien als SVG, höchstens 24 Knoten, sonst die ersten Zeilen),
`src/experiments/RunsPage.tsx`, `src/activity/AgentActivityPage.tsx`, Links auf `/projects`
(`AppHeader`, Landing-Links prüfen), Tests, i18n. „Bestes Training“ je Netz: aus den vorhandenen
Daten der Trainings-Liste ableiten; falls die API es nicht hergibt, ein kleines Feld im Backend
(`projects`-Serializer) in einem eigenen PR davor.

**Akzeptanz:** alle drei Seiten beginnen an derselben linken Kante mit `PageHeader`; genau ein
gefüllter Button je Seite; Leerzustand führt zum nächsten Schritt; Laden mit Skeletten in
Kartenform; Trainings-Tabelle mit `StatusLabel`, auf 390 px gestapelte Zeilen; `/projects` leitet
um; `npm test`, axe grün; Wireframe-Schritt 6 abgehakt.

**Bilder:** die drei Seiten je 1280 und 390, EN und DE, leer und gefüllt; dunkel: Meine Netze.
Maßstab: `16`, `17`.

✅ erledigt (dieser PR). Anders als oben oder zusätzlich:

- **Bestes Training ohne Backend:** aus `GET /api/training/runs/` (die Trainings des Kontos und
  seiner geteilten Netze, mit `project` und `metrics`). Je Netz zählen die abgeschlossenen
  Trainings, verglichen an der aussagekräftigsten Kennzahl, die eines von ihnen hat
  (`experiments/headline.ts`: Test vor Validierung; Genauigkeit, mittlere IoU, R² vor RMSE und
  Verlust; bei Fehlern und Verlust die kleinste). Lädt die Liste nicht, lassen die Karten die
  Zahl weg statt „noch nicht trainiert“ zu behaupten.
- **Vorschau** (`components/NetworkPreview.tsx`): stilisiert statt maßstäblich (die gespeicherten
  Positionen stehen meist senkrecht und wären in 118 px unlesbar): die Schichten in
  Flussrichtung, bis 12 in Reihen zu viert, darüber zu sechst, höchstens 24; Linien nur
  zwischen Nachbarn einer Reihe, die einander speisen. Die Farben der Kategorien kommen aus dem
  Schichten-Katalog (`useCatalog`). Dieselbe Vorschau steht im neuen Beispiel-Dialog.
- **Meine Netze:** Werkzeugzeile mit Suche („/“) und Reihenfolge (in der Adresse); die Suche
  filtert beim Tippen und schreibt die Adresse 300 ms später (ein Feld, das auf die Adresse
  wartet, verlor schnell getippte Zeichen). Die Karte nimmt `.bd-card-action` aus Schritt 5;
  der Button „Öffnen“ reicht über die Karte, ⋯ und Marke liegen darüber; „Öffnen“ entfällt
  dafür im ⋯, neu ist „Trainings ansehen“ (`/runs?project=`). Löschen und Verlassen in der
  Textfarbe der Fehler (wie im ⋯ der `ActionBar`). Die gestrichelte Kachel öffnet einen Dialog
  mit den Beispielen, jedes ein Link auf `/app?example=`. Leer: `EmptyState` mit „Aus einem
  Beispiel beginnen“ (Primär) und „Neues Netz“ (Sekundär), der Kopf ohne Hauptaktion; Suche und
  Reihenfolge erscheinen erst, wenn der Reiter Netze hat. Telefon: gestapelte Zeilen, der Name
  öffnet, Register „Meine · Geteilt“, Suche hinter einem Symbol, Reihenfolge als Menü.
- **Trainings:** Breite der Listen-Vorlage (1140 statt bisher `xl`); die Tabelle scrollt in ihrer
  Karte seitlich. Hauptaktion „Training starten“ (Glossar) öffnet das Trainings-Panel im Editor.
  „Spalten“ und „Vergleich teilen …“ stehen über der Tabelle bei der Anzahl, die Filter in
  einer Zeile darüber. Tabelle nach Konzept 4.8 (Karte, Haarlinien, Kopf in „meta“, Auswahl mit
  3 px Akzent). Telefon: gestapelte Zeilen (`RunsTable stacked`) mit Auswahl, Status, Datensatz
  und Start, Hauptergebnis und ⋯; Filter und Reihenfolge (neueste, älteste, Name, beste
  zuerst) in einem Sheet. „Vergleichen“ ist eine `SectionCard`. Keine Treffer: ein Satz und
  „Filter zurücksetzen“.
- **Agenten-Aktivität:** „Live“ steht als Kennwert-Zeile unter dem Titel, nicht als `status`
  rechts (auf einer Listenseite mit Hauptaktion stünde es mitten in der Zeile). Hauptaktion
  „Einen Assistenten verbinden“, außer im Leerzustand (dort) und solange Freigaben warten
  (dann ist Entscheiden die Aufgabe der Seite; die Freigaben behalten ihr grünes „Genehmigen“).
  „Warten auf Ihre Freigabe“ ist eine `SectionCard` statt eines gelben Kastens, die Anfragen
  Zeilen zwischen Haarlinien mit schlichtem Zeichen, ihre Buttons `sm`. Je Tag eine Karte; die
  Symbol-Scheiben sind schlichte Symbole in Text 2 (Text, wo die Aktion etwas ändert),
  Fehlschlag und Warten als Status-Zeichen. Laden mit Skelett, Fehler als Fehler-Leerzustand
  mit „Erneut versuchen“.
- Neu in `components/layout`: `CardSkeletons`, `RowSkeletons` (erscheinen nach 150 ms) und
  `useSearchShortcut`. `axe-smoke` prüft `/networks` und `/runs`.
- **Nach dem Merge der Ergebnisseite (Schritt 10):** jede Zeile der Trainings führt zu
  `/runs/:id` (Tabelle über das Symbol neben dem Namen, Telefon über den Namen und „Ergebnisse
  öffnen“ im ⋯), ebenso Links auf Trainings in der Agenten-Aktivität.
- **Ergebniszahlen in Inter** (Alexander nach Durchsicht, Konzept 15.8): die Hauptkennzahl der
  Ergebnisseite (72/56 px), die Nebenwerte daneben, das beste Training auf der Netz-Karte und das
  Ergebnis der Telefon-Zeilen stehen in Inter 600 mit Tabellenziffern statt in Fraunces; unter
  jeder Zahl steht der Name ihrer Metrik („Testgenauigkeit“, „Mittlere IoU (Test)“, „R²
  (Validierung)“), aus derselben Kennzahl, die die Zahl wählt (`headlineLabel` in
  `experiments/headline.ts`, auch für `runKpi` und die Liste im Trainings-Panel). Die Preise
  bleiben in Fraunces.
- **Noch nicht:** die vorläufige Regel für `[data-order='2']` und `h2` mit 30 px bleiben:
  Konto und API-Token (Schritt 8), Preise, geteilter Vergleich, geteiltes Netz und 404 haben
  noch `Title order={2}` als Seitentitel (Wireframe 5.2); mit Schritt 8 erledigt. Der geteilte
  Vergleich scrollt seine Tabelle auf dem Telefon noch seitlich.

---

## 8 · Einstellungen (Wireframe-Schritt 7) — **vor Launch**

**Ziel:** `/settings` mit Abschnitts-Navigation: Profil, Sicherheit, Tarif & Verbrauch, API &
Agenten, Aktivität, Ihre Daten, Konto löschen (Konzept 5.7).

**Dateien:** neu `src/settings/SettingsPage.tsx`, `SettingsNav.tsx`, Abschnitte aus
`src/account/AccountPage.tsx`, `src/billing/PlanSection.tsx`, `src/tokens/ApiTokensPage.tsx`,
`src/activity/*` als `SectionCard`s; Routen `/settings`, `/settings/:section`, Redirects von
`/account`, `/tokens`, `/activity`; Konto-Menü in `AppHeader.tsx` (Wireframe 1.3: echte Links,
Verbrauch mit dünnem Meter, „2 warten“ als Text); Tests; i18n.

**Akzeptanz:** jeder Abschnitt hat eine URL und höchstens eine gefüllte Aktion; „Tarif &
Verbrauch“ zeigt Rechenzeit und Speicher als Zahl mit Meter und den Satz „Noch etwa N Trainings
wie …“ (die Schätzung aus dem Training-Panel wiederverwenden); Telefon: Liste → Abschnitt mit
Zurück; Redirects funktionieren; `axe-smoke` um `/settings` erweitert; Wireframe-Schritt 7
abgehakt.

**Bilder:** jeder Abschnitt 1280, „Tarif & Verbrauch“ zusätzlich 390 und dunkel, EN und DE.
Maßstab: `16`, `17`, `18`.

✅ erledigt (dieser PR). Anders als oben oder zusätzlich:

- **Sieben Abschnitte mit eigener Adresse** (`src/settings/sections.ts`): `/settings/profile`,
  `security`, `plan`, `agents`, `activity`, `data`, `delete`. `/settings` zeigt auf breiten
  Bildschirmen das Profil, auf dem Telefon die Liste; eine unbekannte Adresse führt zu
  `/settings`. Das Fenster heißt wie der Abschnitt. `/account`, `/tokens` und `/activity` leiten
  mit Query und Fragment weiter (Lesezeichen, E-Mails, die Rückkehr von Paddle, das Ende der
  Tour „Ich will nur Claude verbinden“ geht direkt nach `/settings/agents`).
- **`LeadCard`** (`src/settings/SettingsSection.tsx`): Die erste Karte eines Abschnitts trägt
  Namen, Satz und Hauptaktion im Kopf; auf dem Telefon stehen sie in `PageHeader` (mit
  „‹ Einstellungen“) und schwebender `ActionBar`, die Karte hat keinen Kopf. Dafür kann
  `SectionCard` ohne `title` stehen (dann kein Kopf und keine eigene Region).
- **Profil**: E-Mail-Adresse und „Sprache und Design“ (Sprache EN | DE, gespeichert am Konto;
  Design Hell | Dunkel | Auto auf diesem Gerät, `components/ColorSchemeSwitch.tsx`).
  **Sicherheit**: Passwort und Zwei-Faktor; „Einschalten“ ist dort Sekundär, damit nur das
  Formular eine gefüllte Aktion hat.
- **Tarif & Verbrauch**: Kopf „Free-Tarif · setzt sich am … zurück“ und „Tarife vergleichen“
  (nur, wo der Server Tarife verkauft); Rechenzeit und Speicher als Zahl in **Inter 600** mit
  Tabellenziffern (32 px, Telefon 28; Entscheidung 15.8 statt Display 34 px), Meter 8 px, darunter
  wofür (Trainings, Vorhersagen, Agenten; Kerne). „Noch etwa N Trainings wie „…“ (x CPU-Min. je
  Training)“: nicht die Schätzung aus dem Panel (die braucht ein Netz und Daten), sondern das
  letzte eigene abgeschlossene Training aus `GET /api/training/runs/` und der Rest des Monats.
  Fuß: eigenes Monatsbudget, Hinweis auf Budgets je Token. Darunter „Abrechnung“ (`PlanSection`
  ohne eigene Tarif-Buttons; „Abo fortsetzen“ Sekundär), „Über das Kontingent hinaus“ (wo
  verfügbar) und „Trainings in diesem Monat“ (die letzten fünf eigenen, Tabelle bzw. gestapelt).
- **API & Agenten** (vorher `/tokens`): erste Karte mit verbundenen Apps und Token (Zeilen
  zwischen Haarlinien, „Widerrufen“/„Trennen“ als Tertiär in Fehlerfarbe), „Token erstellen“
  als Hauptaktion; dann MCP verbinden, Freigaben, Trainings vom eigenen Rechner protokollieren.
- **Aktivität**: die Seite aus Schritt 7 als Abschnitt (`activity/ActivitySettings.tsx`), „Live“
  und die Filter in der ersten Karte, Hauptaktion „Einen Assistenten verbinden“.
- **Ihre Daten** mit „Meine Daten herunterladen“ als Hauptaktion; **Konto löschen** als
  Gefahrenzone (roter Umriss-Button, die Liste dessen, was gelöscht wird).
- **Konto-Menü** (`components/AccountMenu.tsx`, Wireframe 1.3): Name · Tarif, Verbrauch mit
  4-px-Meter (→ Tarif & Verbrauch), „Tarife vergleichen“, Einstellungen, API & Agenten,
  Agenten-Aktivität („2 warten“ bzw. „vor 5 Min.“), Sprache und Design als Segmente aus
  `menuitemradio`, Abmelden; alles echte Links. „Meine Netze“ und „Datenaufbereitung“ sind
  draußen. `AppHeader.tsx` rendert nur noch `<AccountMenu />`. **Für Schritt 9:** Sprache und
  Design stehen jetzt im Konto-Menü; die Umschalter im Kopf können für Angemeldete weg
  (Konzept 5.1), und „Tarife vergleichen“ ersetzt dort „Preise“ für Angemeldete.
- **Die vorläufige `h2`-Regel ist weg**: Preise, geteilter Vergleich, geteiltes Netz,
  Anmelden/Registrieren und 404 haben eine `h1` (`Title order={1}`) statt `h2`, `theme.ts` setzt
  `h2` auf 22 px; der Titel eines Tour-Schritts behält die Display-Schrift über seine Klasse.
  Nebenbei: Abschnitte in den Rechtstexten (Markdown-`h2`) sind damit 22 px Inter statt 30 px.
- Texte, die „Kontoseite“ bzw. „Seite API-Token“ sagten, nennen jetzt den Abschnitt der
  Einstellungen; die Hinweise an Limits führen nach Tarif & Verbrauch bzw. (E-Mail bestätigen)
  ins Profil. E-Mails des Servers (Sicherheits-Hinweise) und die Admin-Anmeldung verlinken
  `/settings/security`. `robots.txt` sperrt `/settings`; `axe-smoke` prüft jeden Abschnitt und
  das offene Konto-Menü.

---

## 9 · Schritt-Leiste und Kopf (Wireframe-Schritt 9) — **vor Launch**

**Ziel:** Der Weg ist in jedem Bildschirm sichtbar (Konzept 5.1, Bild `19`).

**Dateien:** `src/components/AppHeader.tsx` (Kopf nach 5.1), neu `src/components/StepBar.tsx`,
`BottomSteps.tsx`, `NetworkSwitcher.tsx`, `HelpMenu.tsx`, Module, Tests; ein Hook
`useFlowStatus()` (Daten gewählt? Netz gültig/Problemzahl aus `useAnalysis`; Training läuft mit
Epoche aus den Live-Daten; Anzahl der Trainings des Netzes); `src/App.tsx` (Platz unten auf dem
Telefon); `src/builder/Toolbar.tsx` (Netzname wandert in den Umschalter; Speichern als Status);
`i18n` („Builder“ → „Editor“ EN). Vorlage für Aussehen und Markup:
`prototype/new-files/src/components/StepBarProto.*` (Zustände dort fest).

**Akzeptanz**

- Die sieben Zustände aus Bild `19` sind erreichbar und stimmen: offen, hier, erledigt, läuft (mit
  Epoche, auf jeder Seite), blockiert (mit Zahl), „1 neu“.
- `nav` mit `aria-current="step"`; der Zustand ist Teil des zugänglichen Namens.
- Unter 1100 px nur Zeichen für nicht aktive Schritte; unter `sm` die untere Navigation, kein
  ☰-Menü; Gäste sehen oben „Registrieren“.
- Keine doppelten Einträge mehr zwischen Kopf und Konto-Menü (Audit A4).
- „Preise“ steht nicht mehr als Link im Kopf: Angemeldete finden „Tarife vergleichen“ im
  Konto-Menü, Gäste „Preise“ im Hilfe-Menü (Konzept 15.7). Die Tests, die den Link im Kopf suchen
  (`AppHeader.test.tsx`, `AccountBilling.test.tsx`, `PricingPage.test.tsx`), und
  `a11y/pages.test.tsx` (Navigation „Main“ → „Schritte“/„Steps“) anpassen.
- `axe-smoke`, Tastatur-Durchlauf, `npm test`; Wireframe-Schritt 9 abgehakt.

**Bilder:** Kopf in vier Zuständen (bereit, blockiert, läuft, fertig) 1280; 390 mit unterer
Navigation; EN und DE; dunkel.

✅ erledigt (dieser PR, nach Schritt 10 und 8). Anders als oben oder zusätzlich:

- **Dateien:** alles in `src/components/flow/`: `StepBar.tsx`, `BottomSteps.tsx`,
  `StepGlyph.tsx`, `stepText.tsx` (Name, Zusatz und gesprochener Zustand je Schritt),
  `NetworkSwitcher.tsx`, `HelpMenu.tsx`, `Flow.module.css`, `useFlowStatus.ts`,
  `editorStatus.ts` (was der Editor dem Kopf meldet: Name, Prüfung, Speicherstand, gewählte
  Daten, Panel offen, Trainings, und seine Aktionen: umbenennen, Netz öffnen, Panel öffnen,
  Einführung), `runsFeed.ts` (eine Trainings-Liste für die übrigen Seiten, alle 5 s, solange
  eines läuft; im Editor nimmt der Kopf die des Editors). Der Beispiel-Dialog von Meine Netze
  ist `components/ExamplePicker.tsx` geworden, weil der Umschalter ihn auch öffnet.
- **Zustände** wie in Wireframe 1.1 beschrieben; „Epoche“ zählt wie das Panel (die laufende,
  nicht die fertigen). „1 neu“ merkt sich im Browser, wann die Ergebnisse eines Netzes zuletzt
  angesehen wurden (`brickdnn:results-seen`); Trainings, die vor dem ersten Erscheinen der
  Leiste endeten, sind nicht neu.
- **Netzname:** im Editor bleibt er ein Feld, jetzt im Kopf (so bleibt Umbenennen ein Klick,
  und die Tests des Editors finden ihn wie bisher, mit `EditorHeader` aus `test-utils`); der
  Umschalter ist das ▾ daneben, außerhalb des Editors der Name selbst. Die Werkzeugleiste
  verliert Name und „Datei“: ⋯ statt „Datei“; „Neues Netz“, „JSON-Datei öffnen“ und die
  Beispiele im Umschalter, die Einführung („?“ der Leiste und des Menüs) im „?“ des Kopfs.
- **Speichern als Status:** „Gespeichert“ bzw. „Ungespeichert“ mit „Speichern“ daneben, live
  der Live-Status an derselben Stelle. Der Überlauf aus Schritt 2 ist neu eingestellt: „Speichern“
  geht unter 52 rem Leiste ins ⋯ (das Wort bleibt), „Teilen“ und „.py exportieren“ erst unter
  36 rem; dafür fällt unter 46 rem die Größe neben „Gültig“ weg. Bei 1280 px mit beiden Panels
  stehen damit Status, Speicherstand, Teilen, ⋯, Code, Export und Trainieren in einer Zeile.
  Auf dem Telefon ist „.py exportieren“ jetzt ein Symbol (die Leiste passt in eine Zeile).
- **Gäste:** Logo, „?“ (mit „Preise“ und auf dem Telefon „Anmelden“, Sprache, Design),
  auf breiten Bildschirmen Sprache und Design, „Anmelden“ (Ghost) und „Registrieren“; im Editor
  der Name ihres Netzes. Keine Schritt-Leiste.
- **Sprache und Design** haben Angemeldete im Konto-Menü aus Schritt 8 (`AccountMenu.tsx`, im
  Kopf unverändert eingehängt); im „?“ stehen sie nur für Gäste auf dem Telefon.
- **Reihenfolge der Stylesheets:** Mit den neuen Importen des Kopfs legte der Build `theme.ts`
  und seine Module in einen gemeinsamen Chunk, dessen CSS vor dem des Einstiegs (mit Mantines
  Grundstilen) geladen wurde; Mantine gewann dann bei gleicher Spezifität (z. B. der Abstand der
  Register). `vite.config.mjs` legt Mantine, React Flows Stylesheet und `global.css` jetzt in
  einen Chunk `base`, den alle anderen importieren: sein CSS kommt immer zuerst.
- **Bewegung:** die Marke gleitet mit `transform` (Position) und ihrer Breite (Ausnahme, in
  Wireframe 5.7 notiert), 320 ms `--bd-ease-inout`; mit „Bewegung reduzieren“ springt sie. Der
  Seitenwechsel mit View Transitions bleibt Schritt 14.
- **Geprüft:** `npm test`, `npm run build`, `axe-smoke` (angemeldet und Gast, EN und DE, hell
  und dunkel; neu: offenes „?“-Menü, offener Umschalter, Telefon mit unterer Navigation),
  Tastatur (Tab durch Kopf und Leiste, Pfeile in den Menüs, Escape im Namensfeld).
- **Noch nicht:** Tastenkürzel und Kontakt im „?“, „Zuletzt geöffnet“ (der Server kennt nur
  „zuletzt geändert“), der Zustand „blockiert“ für Daten (eine Aufbereitung ohne Zielspalte).

---

## 10 · Ergebnisseite (Wireframe-Schritt 8) — **vor Launch**

**Ziel:** `/runs/:id` als Detailseite (Konzept 5.5, Bild `15`).

**Dateien:** neu `src/experiments/RunPage.tsx` (Route), `src/training/RunView.tsx` aufteilen in
Kopf (Titel, Status, Kennwert-Zeile), `RunKpi` (Hauptkennzahl je Aufgabe: Genauigkeit, R²,
IoU …, mit dem erklärenden Satz), `ActionBar`, Register (Verlauf, Bewertung, Erklärung, Dateien,
Protokoll), `components/LineChart` (Fläche unter der Kurve, Marke „Beste Epoche“, Haarlinien),
Vorhersagen als Panel; `RunsPage.tsx`, `AgentActivityPage.tsx`, Toasts und der Drawer verlinken
auf die Seite; Tests; i18n.

**Akzeptanz:** jede Ergebnis-URL lässt sich neu laden und teilen (im Rahmen der Rechte); eine
Hauptkennzahl, eine gefüllte Aktion („Vorhersagen“); „Löschen“ nur im ⋯ mit Bestätigung;
fehlgeschlagenes Training zeigt Fehler-Notiz und „Erneut starten“; 390 px mit schwebender
Aktionsleiste; Diagramm mit Legende und Tabellen-Ansicht wie heute (Barrierefreiheit der
Diagramme bleibt); `axe-smoke` um die Seite erweitert; Wireframe-Schritt 8 abgehakt.

**Bilder:** Ergebnis Klassifikation, Regression, Segmentierung, Suche, fehlgeschlagen; 1280 und
390; EN und DE; dunkel.

✅ erledigt (dieser PR, vor Schritt 9). Anders als oben oder zusätzlich:

- `RunView.tsx` ist nicht in Dateien zerlegt, sondern in Teile: `useRunModel` leitet einmal ab,
  was ein Training zeigt (Aufgabe, Fortschritt, Werte, Dateien, Downloads), `RunFacts`,
  `metricItems`/`RunMetricTiles`, `RunCurves`, `HybridPhase`, `RunLog`, `RunUsage`,
  `ClassicalResults`, `RunProgress` und `testSetOf` sind exportiert. Das Panel setzt sie wie
  bisher untereinander, `src/experiments/RunPage.tsx` als Seite; `src/experiments/runKpi.ts`
  wählt die Hauptkennzahl, ihren Satz und die Nebenwerte (`headlineMetric` aus `format.ts`).
- Aktionsleiste: Vorhersagen · Gewichte · ⋯ (Skript, In den Editor laden, Löschen) statt Code
  und Ins Netz laden als eigene Buttons; „Protokoll“ und „Dateien“ sind Abschnitte des Registers,
  Hugging Face steht unter „Dateien“. `ActionBar` nimmt jetzt eine fehlende Hauptaktion hin (ein
  laufendes Training hat keine; auf dem Telefon füllt dann die erste Sekundär-Aktion die Leiste).
- „Vorhersagen“ ist ein Panel rechts (Konzept 5.5), kein Aufklappen unter der Leiste.
- „Erneut starten“ legt über die bestehende API (`POST /api/training/runs/`) dasselbe Training
  noch einmal an; `docs/api.md` ändert sich nicht.
- „In den Editor laden“ geht nach `/app` mit dem Netz des Trainings im Navigationszustand; der
  Editor fragt wie beim Laden eines Beispiels, wenn ein anderes Netz auf der Fläche liegt.
- Der Abschnitt des Registers steht in der Adresse (`?tab=evaluation`), damit ein geteilter Link
  dort aufgeht; das Fenster heißt wie das Training.
- Verlinkt: das Panel („Ergebnisse ansehen“), die Nachricht „Training fertig“ und die Zeilen von
  `/runs` (nur das Ziel; die Liste selbst baut Schritt 7 um). Noch nicht: die Agenten-Aktivität
  (öffnet weiter das Panel, mit Schritt 7), `LineChart` mit Fläche und Marke „Beste Epoche“, die
  hochzählende Kennzahl (Schritt 14), Ensembles im Register.
- Nebenbei: „Das Modell erklären“ und die Vorschauen der Erklärungen sind normale
  Sekundär-Buttons ohne Lila (Wireframe 4.1); Tabellen, die in einem eigenen Kasten scrollen
  (Werte pro Epoche, Versuche, Protokoll), sind mit der Tastatur erreichbar und benannt; die
  Kachel-Hinweise „None“, „samples“ und „validation“ sind übersetzt.

---

## 11 · Landing-Screenshots und Marken-Bilder neu — **vor Launch, nach dem letzten UI-Schritt**

**Ziel:** Die Landing zeigt die App, wie sie am 13. Januar aussieht.

**Dateien:** `frontend/landing/screenshots/shots.mjs` (Selektoren und Ausschnitte an neue
Werkzeugleiste, Register, Ergebnisseite anpassen; `TEXTS.de`/`en`), `frontend/landing/images/*`
(alle 15 Motive, EN und DE, alle Breiten), `frontend/scripts/brand-images.mjs` (Open-Graph-Bild,
Link-Vorschau, Social Preview: Papier, Fraunces, neue Knoten) und dessen Ausgaben
(`landing/images/og-image.jpg`, `public/brand/link-preview.png`), `content/*.ts` (Alt-Texte, wo
die Bilder anderes zeigen), `frontend/landing/screenshots/README.md`.

**Vorgehen:** wie in der README: leeres Datenverzeichnis, API und Worker, Build, `vite preview`,
`node landing/screenshots/shoot.mjs` und `--lang de`. Jedes Bild ansehen (feste Ausschnitte).

**Akzeptanz:** `landing.test.ts` grün (jedes Motiv in zwei Breiten, keine ungenutzte Datei); kein
Bild zeigt die alte Oberfläche; das Hero-Bild zeigt Schritt-Leiste, schwebende Panels und
„Trainieren“ als einzige gefüllte Aktion; Open-Graph-Bild 1200 × 630 unter 300 KB.

**Bilder:** die Startseite EN und DE ganz, 1280 und 390.

✅ erledigt (dieser PR, nach Schritt 9). Anders als oben oder zusätzlich:

- **Ergebnisse von der Ergebnisseite:** `segmentation`, `export`, `training-curves`,
  `evaluation`, `search-results` und `explain` kommen von `/runs/:id?tab=…`, nicht mehr aus dem
  Trainingsfenster. `export` zeigt jetzt „Vorhersagen“, die Gewichte und das Register „Dateien“
  mit den drei Downloads (statt der Knopfleiste des Panels), `training-curves` die Karte
  „Trainingskurven“ ohne die Testgenauigkeit darüber, `search-results` die Zeilen des
  behaltenen Modells über den Versuchen. `training-setup` bleibt das Trainingsfenster (dort
  wählt man weiter die Daten).
- **Ausschnitte:** die Bilder unter den Schritten und über den Funktionen im Verhältnis 8 : 5,
  in dem `landing.css` sie zeigt; außerhalb des Editors aus Karten, Dialogen und Überschriften
  gemessen statt fester Rechtecke. Auf den kleinen Ausschnitten der Fläche (`data-flow`,
  `build`, `collaboration`) sind Minimap und Zoom-Knöpfe ausgeblendet (bisher nur bei `build`
  die Minimap), weil sie sonst angeschnitten in einer Ecke stünden. Die Fenster sind je Motiv
  so breit, dass die Schrift im Bild lesbar bleibt (Ergebnisseite 780–1000 px, Daten 1280 px);
  `viewport` darf von der Sprache abhängen (die Versuche auf Deutsch 960 statt 930 px, weil der
  Satz zum besten Versuch dort zwei Zeilen hat).
- **Hero:** ein ungespeichertes Netz (wie bisher): so zeigt die Schritt-Leiste Daten ✓, Netz,
  Training ✓ und „Ergebnisse 1“; als gespeichertes Netz fehlten die Trainings in der Leiste.
- **`setup.mjs`** beendet die Einführung „Erste Schritte“ der beiden Konten, die sonst über
  dem Editor läge.
- **Marken-Bilder:** Papier, Überschrift in Fraunces, daneben ein Stück Fläche mit Punktraster
  und einem kleinen CNN in Knoten wie im Editor (Marke, Form als Chip, Ports, runde
  Verbindungen, Conv2d gewählt); die Schriften der App sind eingebettet. Open-Graph-Bild 80 KB.
- **Alt-Texte** neu bei Hero, Daten, Agenten-Aktivität, Ensemble („editor“), Export (Startseite
  und Anleitung), Fehler-Motiv (Werkzeugleiste), Trainingskurven (EN) und Suche.
- **Für Schritt 12 gesehen, hier nicht geändert:** im Inspektor auf Deutsch „8×8 pixels“ und
  „Eingabe-pixels“ (`explain/learning.ts`, im deutschen Hero sichtbar); „aus 18 Merkmale“ in
  der Prüfung des Trainingsfensters und „Validierung accuracy“ in der Permutation Importance
  (Texte des Servers); englische Teile im Ergebnis des Schritts „Ausreißer behandeln“
  („16 outliers … (IQR rule, k = 1.5)“); die Nummern der Schichtliste im Panel „Modell“
  rutschen bei langen Namen (Ensemble) neben die falsche Zeile.

---

## 12 · Durchsicht vor dem Launch — **vor Launch, zuletzt**

**Ziel:** Nichts Halbes am 13. Januar.

**Vorgehen:** alle Routen der App und alle Seitenarten der Landing in vier Lagen durchgehen
(1280 hell, 1280 dunkel, 390 hell, 390 dunkel), EN und DE; Liste der Reste (alte Badges, alte
`light`-Buttons, feste Grautöne in `*.module.css`: nach `gray-`, `dark-`, `#dee2e6`, `#f8f9fa`,
`#242424` suchen); `axe-smoke` vollständig; Lighthouse auf `/`, `/de/`, `/app`; README-Bilder
und `docs/images` erneuern; `CHANGELOG.md`.

**Akzeptanz:** keine Seite mit gemischtem Alt/Neu; `axe-smoke` ohne schwere Befunde; keine
Konsole-Fehler; `docs/design/wireframe.md` und `design-concept.md` beschreiben den Stand.

✅ erledigt (dieser PR). Durchgesehen: 43 Ansichten der App angemeldet und 21 als Gast, 15
Seitenarten der Landing je Sprache, jeweils 1280 hell/dunkel und 390 hell/dunkel, EN und DE,
mit einem Skript, das je Ansicht Bild, Konsole, seitliches Überlaufen, gefüllte und
`light`-Buttons, getönte Badges und Text der falschen Sprache festhält. Gefunden und behoben:

- **Deutsch mit englischen Resten:** Inspektor „8×8 pixels“, „Eingabe-pixels“
  (`explain/learning.ts`, jetzt i18n); Prüfung des Trainings „aus 18 Merkmale“ (die Zahl kommt
  im Nominativ aus `messages.py`, darum ohne Präposition: „Klassifikation: 18 Merkmale → 2
  Klassen (900 Zeilen)“, ebenso Regression und mit Modell; im Hybrid-Satz ein Semikolon statt
  des zweiten Doppelpunkts); Permutation Importance „Validierung accuracy 74.8 %“ (ganze Sätze
  je Metrik, Zahlen im Format der Sprache); Ergebnis von „Ausreißer behandeln“ „16 outliers
  (1.8 %) … (IQR rule, k = 1.5)“ (`messages.py` übersetzt jetzt Anteile, Anzahl mit Anteil,
  Dezimalzahlen und Ordinalzahlen in Werten; die drei Regeln sind Vorlagen); die Verbindung
  „features“ eines Hybrid-Netzes; „none“ und „0.0604“ in den Werten einer Suche; „Markiert … in
  2 neue Spalten“ (Dativ) umformuliert; „Trainingsläufe“ auf der Landing.
- **„account page“** in `budgets.py` (Texte für Skripte und Agenten), in der Sicherheits-E-Mail,
  der Warnung vor dem Löschen inaktiver Konten, dem Login-Hinweis des MCP-Servers und in
  `refund.md` (nur diese Wendung): jetzt „Settings → Plan & usage“, „Settings → Profile“,
  „Settings → API & agents“, „Settings → Security“, „Settings → Your data“; die E-Mails auf
  Deutsch mit „Einstellungen → …“. `update_translations` hat `.po` und `.mo` erneuert.
- **Schichtliste im Panel „Modell“:** Nummern neben der letzten statt der ersten Zeile (ein
  Listenmarker richtet sich nach der Grundlinie des Buttons); jetzt ein Zähler im Raster, ebenso
  die Modelle eines Ensembles.
- **Eine Hauptaktion je Ansicht:** die Freigaben hatten je Anfrage ein grünes gefülltes
  „Freigeben“ (jetzt Sekundär mit grünem Haken); „Diesen Schwellenwert für Vorhersagen
  verwenden“ war gefüllt neben „Vorhersagen“ (jetzt Sekundär).
- **Telefon:** der geteilte Vergleich lief seitlich über (Tabelle und Segment); jetzt gestapelte
  Zeilen, die Ansichten untereinander. Der englische Kopf der Landing brauchte bei 390 px drei
  Zeilen (unter 26 rem etwas engere Abstände; jetzt eine wie auf Deutsch).
- **Reste des alten Aussehens:** 60 `light`-Buttons für Aktionen (Sekundär, in Fehler-Notizen
  ohne Rot; „Schritt hinzufügen“ im Kopf und „Vergleichen“ Tertiär; Entfernen-Aktionen der
  Analyse Tertiär in Fehlerfarbe); getönte Kacheln und Scheiben hinter Symbolen (Schritte,
  Datensätze, Versionen, Leer- und Fehlerzustände); Kreis-Haken der Tarife und der
  OAuth-Freigabe (jetzt das Zeichen „Fertig“); der getönte Kasten „immer kostenlos“ der
  Preisseite (jetzt Notiz); der lila Rand von „Warum das Modell so entscheidet“; die lila
  Sanduhr der Warteschlange (jetzt das Zeichen „Wartet“). Feste Grautöne in 20 Modulen und in den
  Diagramm-Variablen sind Rollen (`--bd-sunk`, `--bd-hover`, `--bd-line`, `--bd-line-strong`,
  `--bd-surface`, `--bd-accent-soft`); nur der schwarze Grund hinter Bildern bleibt.
- Aus Schritt 6: `Menu.Item color="red"` (red-6, 3,3:1) in sechs Menüs ist jetzt die Klasse
  `bd-menu-danger` (Textfarbe der Fehler).
- Jahre in der Datentabelle als „2,021“: ganze Zahlen werden erst ab fünf Stellen gruppiert.
- README- und Doku-Bilder (`docs/images`) neu: Editor mit Inspektor, Residual-Netz dunkel,
  Code-Dialog, Ergebnisseite des MNIST-CNN, Trainings-Panel dunkel, Bewertung des U-Net.

- Lighthouse fand auf `/app` (Gast, erster Besuch) die Schrittzahl der Einführung in gray-6
  (3,4:1): jetzt gedämpfte Schrift. Die Nummernliste brauchte danach 24 px hohe Zeilen (axe,
  `target-size`).
- Neben „Diesen Schwellenwert …“ zeigten die Vorgaben der Schwelle und F1 ihre Zahlen
  englisch („0.527“): jetzt im Format der Sprache.

**Gemessen:** `npm test` (2091 Tests), `npm run build`, die Backend-Tests der geänderten
Bereiche, `ruff check` und `ruff format --check`; `axe-smoke` angemeldet und als Gast, EN und DE,
hell und dunkel: 132 Prüfungen ohne Befund; Konsole ohne Fehler (außer dem Impressum, dessen
Datei lokal fehlt, und `/oauth/authorize` ohne Parameter); kein Seiten-Überlauf bei 390 px;
Tastatur durch Freigaben, Schichtliste, geteilten Vergleich, Kopf der Landing und Aufbereitung.
Lighthouse (`vite preview`, ohne Kompression; mobil / Desktop; Leistung, Barrierefreiheit, Best
Practices, SEO): `/` 100/100/100/100 beide, `/de/` 99–100/100/100/100, `/app` 47/100/100/100
mobil und 91/100/100/100 Desktop (vorher Barrierefreiheit 96/97; die Leistung des Editors hängt
am Bündel von 1,3 MB, unten unter „Nach dem Launch“). Gesehen, nicht geändert (unten unter „Nach dem Launch“):
englische Server-Sätze der Agenten-Aktivität und der Freigaben, die Zeilen unter den Schritten
der Aufbereitung, der Rest des Glossars, „Registrieren“ gefüllt im Kopf für Gäste, Größen
`xs`/`compact-xs`.

---

## 12a · Gast-Demo — **vor Launch, nach der Durchsicht** ✅

**Ziel:** Wer die App ohne Konto öffnet, sieht nicht nur einen Editor, sondern dieselbe Leiste
mit Beispielen zum Ausprobieren und den Hinweis, wofür es ein Konto braucht (Wunsch von
Alexander: „Man sollte die selbe Leiste sehen aber nur ein paar Beispiel-Daten und Runs etc.
zum Rumspielen“).

**Umgesetzt** (Wireframe 1.5, `docs/training.md` „Examples for visitors“):

- Kopf: Schritt-Leiste und untere Navigation auch für Gäste (`useFlowStatus` mit den
  Beispielen: Daten ✓ beim passenden mitgelieferten Datensatz, Training ✓ mit fertigen
  Beispielen, Ergebnisse mit ihrer Zahl); Sprache und Design der Gäste im „?“ neben der Leiste.
- Daten: die Beispiel-Tabelle „Field trials 2021–2024“ mit Aufbereitung, nur ansehen;
  Training: die Einrichtung mit „Anmelden, um zu trainieren“ und den Kurven eines Beispiels;
  Ergebnisse: drei fertige Trainings (CNN/MNIST, U-Net/Shapes, Gradient Boosting/Tabelle) in
  `/runs` und auf ihrer Ergebnisseite, mit vorab berechneten Erklärungen; Vorhersagen und
  Gewichte nach der Anmeldung. Die Notiz „Sie sehen Beispiele.“ auf jeder Ansicht.
- Server: echte Trainings eines eigenen Kontos ohne Passwort (`brickdnn-examples`), markiert
  in `TrainingRun.example`; `manage.py seed_example_runs` legt an, was fehlt (idempotent), das
  Backend ruft es beim Start auf (`BRICKDNN_EXAMPLE_RUNS=true` in den Einstellungen von
  brickdnn.com); `/api/examples/…` liest nur diese, ohne Login und ohne zu schreiben
  (`tests/test_example_runs.py`).

**Akzeptanz:** ohne Konto auf `/app`, `/data`, `/runs`, `/runs/:id` dieselbe Leiste mit den
Beispielen; genau eine Hauptaktion je Ansicht; nichts, was Rechenzeit kostet, ohne Anmeldung;
kein Zugriff auf fremde Daten (Tests); `axe-smoke` als Gast und angemeldet ohne schwere Befunde.

---

## Nach dem Launch

### Aus der Durchsicht (Schritt 12)

- ✅ **Agenten-Aktivität und Freigaben auf Deutsch.** Der Server schreibt ihre Sätze englisch und
  speichert sie („Listed the training runs“, „Generated code for a network of 7 layers
  (PyTorch)“, „The estimated CPU time … is above the 15 CPU min …“;
  `brick_dnn_core/agent_activity.py`, `approvals.py`). Übersetzen heißt Vorlagen je Werkzeug
  (wie `messages.py`) oder Schlüssel mit Werten speichern. Mit Schritt 17. Erledigt mit
  Vorlagen: `brick_dnn_core/activity_texts.py` übersetzt die gespeicherten Sätze beim Lesen
  (Objekte mit ihrem Fall, Zahlen, Status; deutsche Phrasen enden mit dem Verb, „erledigt“
  mit dem Partizip), auch ältere Einträge; Agenten und der Export bleiben englisch.
- ✅ **Zeilen unter den Schritten der Aufbereitung** (`details[].text`: „bounds 1.2 … 3.4 · 16
  outliers“, „was …“, „kept 3 of 8 categories“, „12 quantiles, median …“; zwölf Stellen in
  `brickdnn/data/steps`) und die übrigen holprigen Zusammenfassungen („{0} von {1} entfernt
  {2}“, „{1} von Zeilen von {2} hinzugefügt“). Mit Schritt 17. Erledigt: `details[].text`
  Teil für Teil (`messages.DETAIL_TEMPLATES`), die Merkmalsauswahl schreibt ganze Sätze je
  Verfahren („12 Merkmale geprüft, 2 davon … entfernt“), Oversampling „{1} von Zeilen aus {2}
  hinzugefügt“.
- ✅ **Gäste: „Registrieren“ gefüllt im Kopf** neben der Hauptaktion der Seite (Editor
  „Trainieren“, Anmelden, Registrieren, 404, geteilte Seiten): zwei gefüllte Buttons je Ansicht.
  Eine Entscheidung (Werbung für das Konto oder Regel 4.1), keine Korrektur. Erledigt:
  „Registrieren“ ist für Gäste Sekundär (umrandet), auf dem Desktop und auf dem Telefon
  (Wireframe 1.1, 1.2, 1.5, 4.1; unten unter „Was Alexander entschieden hat“).
- ✅ **Button-Größen:** `xs` und `compact-xs` stehen noch an vielen Stellen (Wireframe 4.1: nur
  `md`, `sm`, `compact-sm`). Erledigt: 87 Stellen, `xs` → `sm`, `compact-xs` → `compact-sm`
  (auch neben Text in Zeilen und Notizen, als Abweichung in Wireframe 4.1 notiert).
- **Leistung des Editors:** Lighthouse mobil 47 auf `/app` (FCP 6 s bei gedrosseltem Netz
  ohne Kompression), weil der Editor ein JavaScript-Bündel von 1,3 MB (390 KB gzip) lädt. Teilen
  (Diagramme, Erklärungen, Daten-Seite als eigene Chunks) ist mehr als ein schneller Gewinn.
  ✅ erledigt (PR „Editor-Bündel“): jede Seite der App ist ein eigener Chunk (`lazyPage` in
  `App.tsx`, der Editor auch), Deutsch ein eigener Chunk, den nur deutsche Besuche laden, die
  Symbole ein Chunk. Damit keine Seite nach dem App-Chunk auf ihren eigenen wartet, lädt ein
  kleines Skript im Kopf von `app.html` (`landing/preload.ts`) die Chunks und Stylesheets der
  Seite, mit der sie öffnet, und für deutsche Besuche die Texte gleich mit. Vorher lud jede Seite
  2,6 MB JavaScript (796 KB gzip), jetzt `/app` 1,7 MB (533 KB), `/runs` 1,6 MB (504 KB),
  `/data` 1,6 MB (511 KB); Deutsch dazu 240 KB (79 KB). Lighthouse (`vite preview`, je vier
  Läufe abwechselnd vorher/nachher, Median): FCP mobil `/app` 6,0 → 4,7 s, `/runs` 6,3 → 4,4 s,
  `/data` 5,9 → 4,4 s, Desktop 1,3 → 1,0 s; übertragen `/app` 1087 → 889 KB. Die Punktzahl
  schwankte auf der ausgelasteten Maschine mit der Blockierzeit (auch die Landing ohne
  JavaScript fiel zeitweise auf 78), sie taugt hier nicht zum Vergleich. Was bleibt: React DOM,
  Mantine und React Flow (zusammen gut 1 MB) und Sentry (160 KB) im ersten Chunk.
- ✅ **Entwicklungsserver:** zwei gleichzeitige erste Anfragen an `/api/data/steps/` können in
  `manage.py runserver` (Threads) beim Import von `brickdnn.data.steps` eine
  `_DeadlockError` (500) auslösen; gunicorn (Produktion, synchrone Worker) nicht. Einmal
  gesehen. Erledigt: `wsgi.py` und `asgi.py` laden die Schritte und die Aufbereitung vor der
  ersten Anfrage (`brick_dnn_site/preload.py`, `tests/test_preload.py`); Daphnes Threads
  betraf es ebenso. Verwaltungsbefehle laden sie weiter erst bei Bedarf.

### 13 · Training als Wizard (Wireframe-Schritt 10)

`src/training/SetupView.tsx`, `SettingsForm.tsx`, `DataSourcePicker.tsx`, `TrainingDrawer.tsx`:
drei Schritte mit festem Fuß (Konzept 5.6, Bild `14`), Stepper in der Zeichensprache, nicht
Zutreffendes ausblenden, „Direkt starten“. Akzeptanz: MNIST-Beispiel → Trainieren → „Weiter“ →
„Weiter“ → „Training starten“ ohne Scrollen bei 1280 × 800; Kosten in jedem Schritt sichtbar.

✅ erledigt (Branch `claude/design-13-wizard`). Umgesetzt wie Wireframe 2.4 (dort „Umgesetzt“);
anders oder zusätzlich:

- Die Schritte des Steppers sind Buttons: zurück immer, vorwärts, sobald die Schritte davor
  vollständig sind (Daten: Netz gültig, Daten gewählt und passend; Einstellungen: ohne Fehler).
  „Weiter“ ist ebenso gesperrt, der Grund steht im Schritt. Beim Wechsel geht der Fokus auf die
  Frage des neuen Schritts.
- Über dem Stepper bleiben die Register „Neues Training · Trainings“ (im Bild `14` fehlen sie);
  das Panel bleibt randbündig (nicht schwebend mit Radius 24).
- Der Fuß zeigt die Schätzung kurz („≈ 0,5 CPU-Min. · noch 50 CPU-Min. diesen Monat“, bei einer
  Ablehnung „Nicht genug Rechenzeit“ in Fehlerfarbe); die ausführliche Schätzung, der Verbrauch
  des Monats, Warteschlange und Fehler des Starts stehen in Schritt 3, ebenso der Name des
  Trainings. Scheitert „Direkt starten“, springt der Ablauf zu Schritt 3 und sagt dort, warum.
- Auswahl-Karten: Titel ist die Quelle („Mitgelieferte Datensätze“, „Ihre Datensätze“,
  „Zufällige Testdaten“), darunter die Wahl und „passt zu Ihrem Netz (1×28×28)“; die Liste
  darunter enthält alle mitgelieferten Datensätze (die gewählte Zeile mit Beschreibung).
- „Erweitert“ enthält Optimierer, Weight Decay, Loss, Early Stopping, die Aufteilung und
  „Gerät, Zeilen und Seed“; mit einem Fehler darin öffnet es sich und nennt die Zahl.
- Gäste: dieselben drei Schritte; Hauptaktion in jedem Schritt „Anmelden, um zu trainieren“,
  „Weiter“ sekundär daneben, „So sieht ein fertiges Training aus“ in Schritt 1.

### 14 · Bewegung, Ablauf

Schritt-Wechsel mit gleitender Marke (View Transitions über `<Link viewTransition>`), Wizard
vor/zurück, Fortschrittsring je Epoche, Erfolg (Ring schließt, Haken, Kennzahl zählt hoch, Toast),
gestaffeltes Einblenden nach Skeletten (Konzept 7.2, 7.3; Bilder `20`, `21`). Akzeptanz: mit
reduzierter Bewegung identischer Informationsstand; kein Übergang über 520 ms; in Firefox ohne
View Transitions keine Fehler.

✅ erledigt (Branch `claude/design-14-motion`, auf Schritt 13). Werte aus `motion.ts`
(`--bd-t1` … `--bd-t4`, Kurven, neu `--bd-stagger` 40 ms); Wireframe 5.7 beschreibt alles.
Anders oder zusätzlich:

- **Schritt-Wechsel:** `BrowserRouter` übergeht `<Link viewTransition>` (React Router startet View
  Transitions nur in seinen Daten-Routern). Die Links der Schritt-Leiste und der unteren
  Navigation starten die Transition deshalb selbst wie React Router
  (`components/flow/pageTransition.ts`: `document.startViewTransition` um eine synchrone
  Navigation). Nur der Hauptbereich hat einen `view-transition-name`; der Kopf bleibt die
  lebende Seite, die Marke gleitet dort wie bisher (320 ms). Alte Seite 140 ms hinaus (−12 px
  gegen den Weg), neue 200 ms herein (12 px aus der Richtung des Wegs), zurück gespiegelt. Ohne
  View Transitions (Firefox bis zur Unterstützung) kommt nur die neue Seite herein (Web
  Animations, 200 ms). Getestet in Chromium, Firefox ohne View Transitions nachgestellt
  (`startViewTransition` entfernt): keine Fehler. Ein echtes Firefox ließ sich im Container nicht
  installieren. Ein Klick auf den Schritt der offenen Seite bewegt nichts. Der Kopf und die
  Schritte unten auf dem Telefon haben eigene Namen (`bd-header`, `bd-steps`) und liegen während
  der Transition über der Seite: sonst schien Inhalt, der unter ihnen lag, durch, solange er sich
  bewegte (auf dem Telefon immer, auf dem Desktop nach dem Scrollen).
- **Wizard:** der neue Schritt gleitet 16 px aus der Richtung des Wegs und blendet ein (200 ms),
  die Linien im Stepper füllen sich von links (200 ms); der erste Schritt beim Öffnen steht.
- **Fortschrittsring je Epoche:** war mit Schritt 5 vorgezogen (`StatusGlyph`, 320 ms).
- **Erfolg:** ein Zeichen, das „läuft“ war und „fertig“ wird, schließt den Bogen von seinem
  letzten Stand zum Ring und zeichnet den Haken (zusammen 520 ms; Status im Panel, Schritt-Leiste,
  Trainings-Liste). Der Toast „Training abgeschlossen“ und „1 neu“ an den Ergebnissen bestanden
  schon; der Toast kommt, wenn man das Training nicht im Panel verfolgt (dort sagt es die Notiz
  „Fertig.“), und führt mit „Ergebnisse anzeigen“ zur Ergebnisseite, deren Kennzahl hochzählt.
- **Kennzahl zählt hoch:** die Hauptkennzahl der Ergebnisseite (`CountUp`), beim ersten
  Erscheinen im Bild (IntersectionObserver), im Format der Sprache; Screenreader hören den Wert
  sofort. Die Kacheln im Panel zählen nicht (sie wachsen während des Trainings schon mit).
- **Gestaffeltes Einblenden:** die Klasse `.bd-stagger` an den Netz-Karten (und Zeilen auf dem
  Telefon) und den Zeilen der Trainings-Tabelle (und den gestapelten Zeilen): 8 px, 200 ms,
  40 ms Abstand, höchstens sechs Stufen. Was ein Klick in der Tabelle aufklappt (die Versuche
  einer Suche), kommt ohne Wartezeit.
- **Weniger Bewegung:** alles steht sofort, Informationsstand gleich: die Schritt-Links starten
  keine View Transition, Ring und Haken des Erfolgs stehen ohne Wartezeit, `.bd-stagger` ohne
  Verzögerung, die Kennzahl steht. Die Pseudo-Elemente der View Transitions stehen in einer
  eigenen Regel neben der globalen: ein Browser ohne View Transitions verwirft eine Regel mit
  einem Selektor, den er nicht kennt, und mit ihr wäre auch die globale Regel verloren (der Build
  trennt solche Listen schon selbst, der Entwicklungsserver und der Quelltext nicht).

### 15 · Fläche in Bewegung

Schicht greifen und absetzen, Port-Antwort, Verbindung zeichnet sich, Datenfluss-Punkte in der
Tour und während eines Trainings (Konzept 7.3, 7.5). Akzeptanz: höchstens 12 animierte
Verbindungen; Animationen pausieren beim Ziehen/Zoomen; 60 Bilder/s im Beispiel „U-Net“ auf einem
Mittelklasse-Telefon (DevTools, 4-fache Drosselung als Näherung).

✅ erledigt (dieser PR; Wireframe 5.7). Umgesetzt und anders als oben:

- Greifen und Absetzen auf der Fläche (Klasse `dragging` von React Flow), eine neue Schicht setzt
  sich ebenso; das Vorschaubild aus der Palette hängt wie eine gegriffene Schicht. Ports beim
  Verbinden über `useConnection` je Knoten (passend: Hof und 135 %, unpassend 40 %, Grund als
  Tooltip); die Linie beim Ziehen gestrichelt in Akzent.
- Die Verbindungen zeichnet eine eigene Kante (`MotionEdge`, statt React Flows `smoothstep`,
  derselbe Pfad); eine neue zeichnet sich per Web Animations (`stroke-dashoffset`, 320 ms), die
  Form im Ziel blendet ein.
- Datenfluss: ein Punkt je Verbindung, keine SVG-Animation, sondern ein Element in React Flows
  Ebene für Beschriftungen, bewegt per `transform` mit Keyframes entlang des Pfads (24 Punkte):
  läuft auf dem Compositor. In der Tour die Verbindungen in den aktuellen Schritt (beim Input
  die aus ihm heraus), während ein Training läuft die ersten zwölf Verbindungen des Netzes.
  Beim Ziehen, Zoomen und Verschieben stehen die Punkte (`setCanvasMoving`).
- Gemessen (Playwright, Chrome, 4-fache CPU-Drosselung, U-Net): Tour mit Datenfluss 60 Bilder/s,
  kein langer Frame, Desktop und Telefon; die Punkte stehen beim Verschieben und laufen danach
  weiter. Während eines Trainings (12 Punkte) 42–50 Bilder/s, aber mit denselben langen Frames
  (400–800 ms) wie ohne Punkte (vorher, Schritt 16: 49–58 Bilder/s): das Neuzeichnen des
  Editors bei jedem Abruf des Fortschritts, nicht die Punkte (ohne Punkte, reduzierte Bewegung,
  dieselben Werte; Stil und Layout je Frame 0 ms). Auf der ausgelasteten Maschine gemessen.
- Nicht umgesetzt: Einfügemarke bzw. Hof am Zielknoten beim Ziehen aus der Palette (Ablegen
  verbindet nicht), „Verbindung löschen blendet aus“.

### 16 · Telefon-Editor (Wireframe-Schritt 12)

Senkrechtes Auto-Layout unter `sm`, Knoten in voller Breite, Bottom-Sheets für Palette und
Eigenschaften, Aktionsleiste (Bild `17`, vierter Screen).

✅ erledigt (dieser PR; Wireframe 2.3 „Telefon“). Anders als oben oder zusätzlich:

- Die Reihenfolge folgt den Daten, nicht den Zeilen des Desktop-Layouts; Verbindungen, die nicht
  zur nächsten Schicht gehen (U-Net, Residual, Zweige), laufen als Klammern in Spuren rechts.
  Gespeichert wird weiter das Layout breiter Bildschirme; „Layout aufräumen“ wirkt darauf.
- Ports nur am gewählten Knoten, beim Hover und beim Verbinden; Verbinden geht auch über
  „Verbindungen“ in den Eigenschaften.
- `.py exportieren` bleibt als Symbol in der Werkzeugleiste (Ziel der Einführung), statt im ⋯.
- Desktop und Tablet (ab `sm`) unverändert (pixelgleich auf den Bildern).

### 17 · Preise aus einer Quelle (Wireframe-Schritt 13), Wording-Rest (Schritt 11) ✅

Eine Preis-Komponente bzw. ein Datensatz für EN und DE; „≈ N Trainings wie …“ je Tarif; die
offenen Glossar-Punkte aus dem Wireframe (Schritt 11).

**Umgesetzt** (vor dem Launch, auf Wunsch von Alexander): `src/billing/planData.ts` hält die
Tarife von brickdnn.com (vorher in `landing/site.ts`, das sie weiter anbietet);
`src/billing/planCard.ts` sagt, was eine Tarif-Karte enthält, für die App (`planLines`) und die
Website (Karten von `/pricing` und `/de/preise/`, beim Build) mit den Texten der App. Jede
Karte nennt „≈ N Trainings wie das kleine CNN auf MNIST pro Monat“ (`REFERENCE_TRAINING`, 1,5
CPU-Minuten, auf zwei Stellen abgerundet: Free ≈ 40, Starter ≈ 480, Plus ≈ 1.600, Pro ≈
4.800). Preise, Grenzen und Paddle-IDs unverändert; Vorab-HTML von `/pricing` und CSP geprüft.
Glossar: siehe Wireframe, Migrationsplan Schritt 11.

### L · Daten kennzeichnen (Labeling-Konzept, L1–L13 und Phase E)

Aus [`labeling-concept.md`](labeling-concept.md), Abschnitt 8; Alexanders Entscheidungen
(Dezember 2026): Hybrid wie empfohlen; das ganze MVP (L1–L3) und alles danach; Wörter nach 5.8
(„kennzeichnen / offen / Vorschlag / bestätigt“, „(Labeling)“ einmal in der Anleitung); Masken
mit Editor (L12) und Austausch (L13), L13 zuerst; Kennzeichnen von Hand frei in allen Tarifen,
begrenzt über Speicher, Rechenzeit und `label_suggest_items` (2.000 / 20.000 / 100.000 /
200.000); Warn-Mail vor dem automatischen Löschen. Phase E kam danach dazu: vortrainierte
Einbettungen für Gruppen erlaubt, gemeinsames Kennzeichnen, Klick-Masken auf dem vorhandenen
Worker. Je Phase ein Branch (`claude/labeling-a` … `-e`), jeder auf dem vorigen; Abweichungen vom
Konzept stehen in [`docs/labeling.md`](../labeling.md) („Decisions“).

| # | Schritt | Phase | Stand |
|---|---|---|---|
| L1 | Datenmodell und API (`LabelSet`, `Label`, `/api/labeling/`), Speicher, Aufbewahrung mit Warn-Mail, Datenexport, Konto löschen, Glossar | A | ✅ |
| L2 | Tabellen kennzeichnen: Filter „Ohne Zielwert“, Zeilen-Formular, Schritt „Kennzeichnungen übernehmen“, Fix „Zeilen kennzeichnen“, neue Zielspalte | A | ✅ |
| L3 | Bilder kennzeichnen: Upload, Vorschaubilder mit signierten Adressen, `/data/labels/:id` (Einzeln/Raster), Tastatur, Klassen, Datensatz über `labels.csv`, Gruppe „Bilder“ | A | ✅ |
| L4 | Austausch, einfach: CSV hinein und hinaus, ZIP mit Klassenordnern, Übungsbestand, Anleitung | A | ✅ |
| L5 | Vorschläge aus einem Training (Auftrag in der Warteschlange, „Unsichere zuerst“, „Offene Daten vorschlagen“, `label_suggest_items`) | B | ✅ |
| L6 | Vorschläge gesammelt nutzen (ab … % übernehmen, „Vorschläge ins Training“, Schutzregeln, Zahlen je Quelle) | B | ✅ |
| L7 | Assistenten: MCP-Werkzeuge, Freigabe „Kennzeichnen“, Aktivität, Label-Studio-JSON für Klassen | B | ✅ |
| L8 | Gruppen (Einbettungen aus dem eigenen Netz bzw. PCA, k-Means, Raster je Gruppe, „Vielfalt“) | C | ✅ |
| L9 | Regeln für Tabellen | C | ✅ |
| L10 | Fehlersuche („Modell widerspricht“, widersprüchliche Zeilen) | C | ✅ |
| L11 | Halbüberwachte Modelle (`SelfTrainingClassifier`, `LabelSpreading`) | C | ✅ |
| L13 | Austausch für Masken (COCO hinein, Label Studio hinein/hinaus, ZIP `images/` + `masks/`) | D | ✅ |
| L12 | Masken-Editor | D | ✅ |
| E1 | Gemeinsam kennzeichnen (Zuweisen, zweite Meinung, Übereinstimmung) | E | ✅ |
| E2 | Vortrainierte Einbettungen für Gruppen | E | ✅ |
| E3 | Klick-Masken auf dem vorhandenen Worker | E | ✅ |

---

## Was Alexander entschieden hat

Konzept, Abschnitt 15: alle Vorschläge angenommen (10. Dezember 2026). Serife in der App für
Seitentitel, Dialog- und Leerzustand-Titel und Leitwort der Notiz (die Hauptkennzahl und alle
Ergebniszahlen nach Durchsicht in Inter 600, mit dem Namen der Metrik darunter: 15.8); Lead im Hero
auf zwei Sätze; vor dem Launch die Schritte 0–12; Feldlinie 3:1; Landing-Bilder nur hell;
Telefon-Kopf für Gäste nur mit „Registrieren“; „Preise“ für Angemeldete im Konto-Menü, für Gäste
im Hilfe-Menü, sobald der Link im Kopf entfällt.

Nach der Durchsicht (Dezember 2026): „Registrieren“ im Kopf der Gäste ist Sekundär (umrandet),
auf dem Desktop und auf dem Telefon, damit jede Ansicht genau eine gefüllte Hauptaktion hat
(Regel 4.1 statt Werbung für das Konto). Das Hero-Bild der Landing läuft weiter über den rechten
Rand, zeigt bei 1280 px aber „Trainieren“ ganz.
