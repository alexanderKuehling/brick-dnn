# Brick DNN · Design-Konzept „Atelier“

Stand: 10. Dezember 2026 · Grundlage: `origin/main` (`fa8e29f`) · Sprache der Oberfläche: EN/DE,
Deutsch mit „Sie“ und „Training/Trainings“.

Dieses Konzept ist die visuelle und die Bewegungs-Ebene **auf** dem Wireframe
(`docs/design/wireframe.md`, `wireframe.html`) und dem Audit (`docs/design/ux-audit-2026-12.md`).
Die Struktur des Wireframes bleibt: App-Shell und Routen, fünf Seitenvorlagen, der Weg
Daten → Netz → Training → Ergebnisse → Nutzen mit genau einer Hauptaktion pro Ansicht, die Regeln
für Panel/Drawer/Modal/Seite und für Leer-, Lade- und Fehlerzustände, das Glossar. Wo ich davon
abweiche, steht es in Abschnitt 13 mit Grund.

Du hast unterwegs dreimal entschieden; das Konzept folgt dem:

- Richtung **A „Atelier“** (Checkpoint 1), mit den schwebenden Leisten und fließenden Verbindungen
  aus Richtung B.
- Tabs, Badges und Hinweise **typografisch statt in Behältern** (Checkpoint 2b: „Viel besser“).
- Maß der Bewegung wie in Checkpoint 4 gezeigt.

Dateien zu diesem Konzept (in `docs/design/`):

| Datei | Inhalt |
|---|---|
| `design-concept.md` | dieses Dokument |
| [`implementation-plan.md`](implementation-plan.md) | Umsetzungsplan in PR-großen Schritten |
| [`design-concept.html`](design-concept.html) | dasselbe zum Ansehen: Tokens, Bausteine, Screens, Bewegung (hell/dunkel, telefontauglich; die Bilder kommen aus `images/`) |
| [`images/NN-*.webp`](images/) | alle Bilder (Liste im Anhang A) |

Die drei Schriftdateien (woff2) liegen ab Schritt 1 des Plans in `frontend/src/fonts/`, das
Skript, das sie erzeugt, in `frontend/scripts/fontbuild.py` (Abschnitt 10).

Arbeitsmaterial, das nicht im Repository liegt: der Prototyp als Patch mit seinen neuen Dateien
(`prototype/`, Anhang B), die Mockups als eigenständige HTML-Seiten zum Nachmessen (`mockups/`:
`screens.html` mit Wizard, Ergebnisseite, Einstellungen, Meine Netze, Telefon; `foundation.html`
mit Tokens und Bausteinen; `flow.html` mit Bewegung; `compare.html` alt/neu) und die Skripte für
Bilder und Kontraste (`tools/`: `cap.mjs`, `shots.mjs`, `landing-shots.mjs`, `contrast.mjs`; sie
erwarten die laufende App und die Daten aus `frontend/landing/screenshots/setup.mjs`). Wo Konzept
und Plan diese Ordner nennen, sind sie gemeint; alle Werte, die sie zeigen, stehen in diesem
Dokument.

Inhalt: 1 Prinzipien · 2 Kritik am Ist-Zustand · 3 Grundlagen (Tokens) · 4 Komponenten ·
5 Layout und Seitenvorlagen · 6 Arbeitsfläche · 7 Bewegung · 8 Dunkler Modus ·
9 Barrierefreiheit · 10 Schriften und CSP · 11 Landing · 12 Wireframe-Abgleich ·
13 Bewusste Abweichungen · 14 Abhängigkeiten · 15 Entscheidungen ·
16 Umsetzungsplan (Kurzfassung) · Anhang

---

## 0. Kurzfassung

**Warmes Papier, Tinte, ein Indigo. Typografie statt Behälter. Tiefe statt Rahmen. Ein sichtbarer
Weg.**

- **Bleibt:** Logo, Name, die Markenfarbe `brick-6` `#3d36db`, Mantine 9, die Struktur des
  Wireframes, die ganze Arbeit an der Barrierefreiheit (Fokusring, nachgeschärfte Textfarben,
  Skip-Link, reduzierte Bewegung).
- **Neu:** warme Neutraltöne statt Weiß und kaltem Grau, ein blauschwarzes Dunkel statt neutralem
  Grau; eine weiche Serifenschrift (Fraunces) für Überschriften und Seitentitel, Inter für alles
  Bedienbare und für Ergebniszahlen (Entscheidung 15.8), beide selbst gehostet; Rundungen 6/8/10/16/24; fünf leise
  Schatten-Stufen statt Rahmen; Status als Ring-Zeichen mit Wort, Hinweise als Randnotiz, Tabs als
  Register; die Schritt-Leiste im Kopf; ruhige Bewegung in Flussrichtung (120–520 ms).
- **Aufwand:** keine neue Laufzeit-Abhängigkeit. Drei Schriftdateien, zusammen 107 KB
  (Inter 48 KB, Fraunces 19 KB, JetBrains Mono 40 KB). Der größte Teil des neuen Aussehens kommt
  aus `theme.ts` und rund 300 Zeilen CSS.
- **Geprüft:** Der Prototyp (echte App, echtes Backend, Daten aus `setup.mjs`) besteht
  `scripts/axe-smoke.mjs` auf Deutsch, hell und dunkel: 38 Prüfungen, keine schweren oder
  kritischen Befunde. Alle Textfarben sind gegen ihre Flächen gerechnet (kleinster Wert 4,9:1,
  Abschnitt 9).

---

## 1. Prinzipien

1. **Papier und Tinte.** Die Seite ist warmes Papier (`#faf8f4`), Flächen sind weiß und liegen
   leicht darüber, Text ist Tinte (`#1c1b2e`), kein reines Schwarz. Im Dunkeln dieselbe Idee in
   Blauschwarz.
2. **Typografie statt Behälter.** Was sich mit Schrift, Gewicht und einer Haarlinie sagen lässt,
   bekommt keinen Kasten, keine Pille und keine Farbfläche. Status ist ein Zeichen und ein Wort,
   ein Hinweis ist eine Randnotiz, Kennwerte sind eine Textzeile.
3. **Tiefe statt Rahmen.** Flächen heben sich durch einen leisen Schatten und eine Haarlinie ab.
   Eine deutliche Linie gibt es nur, wo sie Funktion hat: an Feldern (3:1).
4. **Ein Weg, eine Hauptaktion.** Die Schritt-Leiste zeigt immer, wo man steht. Pro Ansicht ist
   genau ein Button gefüllt, und er führt zum nächsten Schritt (Wireframe, Abschnitt 3).
5. **Farbe ist Zustand.** Indigo gehört der Hauptaktion, der Auswahl und dem aktiven Schritt.
   Grün, Gelb, Rot stecken in Zeichen, Rot bei echten Fehlern auch im Wort. Keine dekorativen
   Farbflächen, keine Verläufe.
6. **Ruhige Bewegung in Flussrichtung.** Kurz, ohne Federn, nur `transform` und `opacity`.
   Bewegung erklärt, woher etwas kommt; sie schmückt nicht.
7. **Für alle gleich gut.** Kontrast ≥ 4,5:1 für Text, sichtbarer Fokus, Bedeutung nie nur über
   Farbe, alles auch ohne Bewegung verständlich.

---

## 2. Kritik am Ist-Zustand

Bilder: [`01-ist-landing.webp`](images/01-ist-landing.webp) bis
[`06-ist-telefon.webp`](images/06-ist-telefon.webp) (heutige Oberfläche, nummerierte Befunde). Das
Audit bewertet Struktur und Ablauf; hier geht es um das Aussehen, gemessen an deinen drei Wörtern.

### Nicht „weich“

| Befund | Wo | Warum es hart wirkt | Antwort |
|---|---|---|---|
| Alles ist eine umrandete Kiste. Im Editor zählt man über 40 Rahmen: jede Schicht der Palette, jeder Button, jedes Info-Feld | `02` (2, 3, 6) | 1 px `#dee2e6` um jedes Element; Rahmen konkurrieren mit dem Netz | Palette als Liste ohne Rahmen, Symbol-Buttons ohne Rahmen, Panels als schwebende Karten (6.6) |
| Radius 8 px überall, daneben 999 und 12 px ohne System | `01` (3, 4) | Kleine Rundung an großen Flächen wirkt technisch | Skala 6/8/10/16/24, Verwendung pro Stufe festgelegt (3.5) |
| Verbindungen 1 px grau, rechtwinklig | `02` (5) | Sieht nach Schaltplan aus, nicht nach Fluss | 1,75 px, Eckradius 18, runde Enden, Akzent bei Hover/Auswahl (6.3) |
| Drawer mit scharfer Kante, Schleier 60 % schwarz | `03` (1) | Der Editor verschwindet, der Wechsel ist ein Schnitt | Schleier 32 % Tinte, Rundung 24 px an der Innenkante, Schatten Stufe 4 |
| Gesättigte Vollflächen (grüne Hinweise, blaue Schalter, lila Badges) | `03` (2), `04` (3, 4) | Farbflächen sind die lautesten Elemente der Seite | Notiz, Ring-Status, typografische Marken (4.4–4.6) |

### Nicht „edel“

| Befund | Wo | Warum | Antwort |
|---|---|---|---|
| Keine eigene Schrift. `Inter` steht in `theme.ts` und `landing.css`, wird aber nirgends geladen; wer es nicht installiert hat, sieht Segoe UI oder Roboto | überall | Das Aussehen hängt vom Rechner ab; die Überschriften haben keinen Charakter | Inter und Fraunces selbst gehostet (Abschnitt 10) |
| Reines Weiß und kaltes Grau, im Dunkeln neutrales `#242424` | `01` (6), `05` (6) | Mantine-Standard, kein Bezug zur Marke | Warme Neutraltöne „Stein“, dunkel „Tinte“ (3.1, 3.2) |
| Versalien-Badges, Pillen mit Tönung, Hinweis-Kästen | `04` (4), `05` (2) | Der übliche Baukasten-Look | Typografisch (4.4–4.6) |
| Neun gleich laute Kacheln im Ergebnis, die wichtigste Zahl im Fließtext | `03` (2, 4, 5) | Keine Hierarchie | Eine große Hauptkennzahl (Inter 600, der Name ihrer Metrik darunter), der Rest als ruhige Zeile (5.5) |
| Sechs Button-Größen, drei Varianten für dieselbe Rolle („light“, „default“, „filled“) | `04` (1), `05` (3) | Unruhe | Zwei Größen, vier Rollen (4.1) |
| Minimap und Zoom-Knöpfe im React-Flow-Standard | `02` (7, 8) | Fremdkörper | Gerundet, mit Haarlinie und Schatten 2, gedämpfte Farben (6.5) |

### Kein „Flow“

| Befund | Wo | Warum | Antwort |
|---|---|---|---|
| Der Weg ist nicht sichtbar (Audit A1) | `02` (1) | Kopfzeile ist eine Linkliste | Schritt-Leiste mit Zustand in jedem Schritt (5.1, Bild `19`) |
| Werkzeugleiste bricht um, fünf lose Symbol-Kästchen | `02` (2) | Die Hauptaktion schwimmt | Eine schwebende Leiste: Status links, Hauptaktion rechts |
| Ergebnis in einer Schublade (Audit A2) | `03` | Kein Ort, keine URL | Ergebnisseite mit Kennzahl, Aktionsleiste, Register (5.5, Bild `15`) |
| Keine Bewegungssprache: nur Mantine-Standard und `box-shadow 120ms` am Knoten | überall | Wechsel sind Schnitte | Tokens und Regeln für Bewegung (Abschnitt 7, Bilder `20`, `21`) |
| Landing: Produktbild beginnt bei 670 von 900 px, zeigt die alte Oberfläche | `01` (5) | Man sieht das Produkt nicht | Hero zweispaltig, Bild neben der Überschrift, neu aufgenommen (Abschnitt 11) |

Was gut ist und bleibt, steht im Audit („Was schon gut ist“): Barrierefreiheit, Fehlererklärungen
am Netz, die Daten-Aufbereitung, die Rechenzeit-Schätzung, die ruhige Landing.

---

## 3. Grundlagen (Tokens)

Bild: [`09-grundlagen-tokens.webp`](images/09-grundlagen-tokens.webp). Die Rollen heißen in CSS
`--bd-*`; in der App setzt sie `cssVariablesResolver` in `theme.ts`, auf der Landing `:root` in
`landing.css`.

### 3.1 Farbrollen

| Rolle | CSS-Variable | Hell | Dunkel | Verwendung |
|---|---|---|---|---|
| Seite | `--bd-bg` | `#faf8f4` | `#111119` | Hintergrund jeder Seite (`body`) |
| Fläche | `--bd-surface` | `#ffffff` | `#191923` | Karten, Kopf, Panels, Felder (= `--mantine-color-body`) |
| Erhöht | `--bd-raised` | `#ffffff` | `#20202d` | Menüs, Dialoge, Knoten, Sekundär-Buttons |
| Vertieft | `--bd-sunk` | `#f3f0e9` | `#0c0c13` | Arbeitsfläche, Wells, Code, Spuren von Metern |
| Hover | `--bd-hover` | `#f5f2ec` | `#272735` | Zeilen, Ghost-Buttons, Menüeinträge |
| Haarlinie | `--bd-line` | `#e9e5dc` | `#313143` | Karten, Trenner (dekorativ) |
| Kontur | `--bd-line-strong` | `#d5d0c4` | `#3b3b4e` | Sekundär-Buttons, Register-Linie |
| Feldlinie | `--bd-line-field` | `#8f8a80` | `#77758f` | Felder, Checkbox, Radio, Schalter aus (≥ 3:1) |
| Text | `--mantine-color-text` | `#1c1b2e` | `#eeedf6` | Überschriften, Werte, Beschriftungen |
| Text 2 | `--bd-text-2` | `#45435a` | `#c9c7d9` | Fließtext, Erklärungen |
| Gedämpft | `--mantine-color-dimmed` | `#64617a` | `#a19fb5` | Metadaten, Platzhalter |
| Akzent | `--mantine-primary-color-filled` | `#3d36db` (brick-6) | `#4a42dc` (brick-5) | Hauptaktion, Auswahl, aktiver Schritt |
| Akzent Hover | – | `#2f29c2` (brick-7) | `#615ae0` (brick-4) | Hover und Druck der Hauptaktion |
| Akzent-Text | `--mantine-color-anchor` | `#2f29c2` | `#a9a4f7` | Links, Tertiär-Buttons |
| Akzent hell | `--bd-accent-soft` | `#eeedff` | `#23223f` | Auswahl-Fläche (Zeile, Karte, aktiver Schritt am Telefon) |
| Akzent-Linie | `--bd-accent-line` | `#d2cffa` | `#3a3875` | Rand einer gewählten oder angehobenen Karte |
| Erfolg | `--mantine-color-green-text` | `#237133` | `#5fcf95` | Zeichen „Fertig“, „Gültig“, „Bereit“ |
| Warnung | `--mantine-color-yellow-text` | `#a15300` | `#f0b95a` | Zeichen „Limit nahe“ |
| Fehler | `--mantine-color-red-text` | `#ad2424` | `#ff8e85` | Zeichen und Wort bei Fehlern |
| Info | `--mantine-color-blue-text` | `#165a9a` | `#7db8f2` | nur Diagramme und Verweise; „Läuft“ nutzt den Akzent |
| Fokusring | `--app-focus-ring` | `#3d36db` | `#857fe8` (brick-3) | Tastaturfokus, Auswahlring (bleibt wie heute) |
| Verbindung | `--bd-edge` | `#8c8798` | `#6e6c86` | Verbindungen auf der Fläche (≥ 3:1) |
| Schleier | `--bd-scrim` | `rgb(28 27 46 / 32%)` | `rgb(5 5 10 / 56%)` | hinter Dialog und Drawer |

Hell bleiben die Textfarben der Farben aus `LIGHT_INK` wie heute; sie bestehen auch auf Papier
(Abschnitt 9). Die Mockups zeigen für Erfolg `#1c7447`; nimm `LIGHT_INK.green` `#237133`, das ist
schon geprüft und fast gleich. Dunkel kommt eine kleine Karte `DARK_INK` dazu (grün `#5fcf95`,
gelb `#f0b95a`, rot `#ff8e85`, blau `#7db8f2`), gesetzt wie `LIGHT_INK` als `-text`,
`-light-color` und `-outline`: etwas ruhiger als Mantines Stufe 4, alle über 7:1 auf den dunklen
Flächen. Die übrigen Farben behalten im Dunkeln Mantines Werte.

Die Kategorie-Farben der Schichten (`CATEGORY_COLORS`) bleiben. Sie erscheinen nur noch als kleine
„Brick“-Marke (14 × 9 px) am Knoten und in der Palette, nicht mehr als getönter Kopf.

### 3.2 Mantine-Paletten

Zwei eigene Zehner-Skalen ersetzen `gray` und `dark`. So bekommen alle Mantine-Komponenten die
neuen Töne, ohne dass man jede einzeln überschreibt.

| Index | `gray` = „Stein“ | Mantine nutzt es für | `dark` = „Tinte“ | Mantine nutzt es für |
|---|---|---|---|---|
| 0 | `#faf8f4` | Papier, Hover | `#eeedf6` | Text |
| 1 | `#f3f0e9` | vertieft, Segment-Spur | `#c9c7d9` | Text 2 |
| 2 | `#eeeae2` | – | `#a19fb5` | gedämpft |
| 3 | `#e9e5dc` | Rahmen von Paper, Tabs, Tabelle, AppShell | `#77758f` | Feldlinie |
| 4 | `#d5d0c4` | `default-border` (Sekundär-Buttons) | `#313143` | Rahmen, `default-border` |
| 5 | `#b7b2a8` | – | `#272735` | Hover |
| 6 | `#8f8a80` | Feldlinie | `#20202d` | erhöht (`default`) |
| 7 | `#64617a` | gedämpft | `#191923` | Fläche (`body`) |
| 8 | `#45435a` | Text 2 | `#111119` | Seite |
| 9 | `#1c1b2e` | Text (`black`) | `#0c0c13` | vertieft |

`brick` bleibt unverändert. `primaryShade: { light: 6, dark: 5 }` (wie im Wireframe 5.6): Weiß auf
brick-5 hat 6,8:1.

Seite und Fläche trennen: `--mantine-color-body` bleibt die **Fläche** (weiß bzw. `dark-7`), damit
Paper, Menü, Dialog und Kopf ohne Zutun weiß sind. Die **Seite** setzt `global.css`:
`body { background-color: var(--bd-bg); }`.

### 3.3 Schrift

| Rolle | Schrift | Größe / Zeile | Gewicht | Laufweite | Wo | Mantine |
|---|---|---|---|---|---|---|
| display-xl | Fraunces | `clamp(2.375rem, 1.3rem + 3.9vw, 3.875rem)` / 1.03 | 500 | −0.02em | Landing h1 | – (landing.css) |
| display-l | Fraunces | `clamp(1.75rem, 1.35rem + 1.5vw, 2.5rem)` / 1.1 | 500 | −0.02em | Landing h2 | – |
| title | Fraunces | 30 / 1.15 (Telefon 26) | 500 | −0.018em | Seiten-h1 der App | `Title order={1}` + Klasse |
| dialog | Fraunces | 22 / 1.2 | 500 | −0.012em | Dialog-Titel, Leerzustand-Titel | `h2` + Klasse |
| kpi | Inter | 48 / 1 (Ergebnisseite 72, Telefon 56; Netz-Karte 22, Listenzeile 15–17) | 600 | −0.035em (groß) bis −0.01em, Tabellenziffern | Ergebniszahlen: Hauptkennzahl, bestes Training, Ergebnis in Listen; darunter immer der Name der Metrik (16/550 bzw. „meta“, Text 2) | `theme.other.kpiSize` |
| lead | Fraunces | 15.5 / 1.5 | 500 | −0.005em | Leitwort einer Notiz | Klasse |
| h2 | Inter | 18 / 1.3 | 650 | −0.012em | Abschnitt (SectionCard) | `h3`, `h4` |
| h3 | Inter | 15 / 1.35 | 600 | −0.006em | Karte, Panel | `h5` |
| body | Inter | 14 / 1.5 | 400 | 0 | App-Text | `sm` |
| read | Inter | 16 / 1.6 | 400 | 0 | Landing, Anleitungen, Erklärtexte | `md` |
| label | Inter | 13 / 1.3 | 550 | 0 | Feldbeschriftung, Status | – |
| meta | Inter | 12 / 1.4 | 450 | 0 | Metadaten | `xs` |
| overline | Inter | 11 / 1.2 | 600 | +0.07em, Versalien | nur Palette-Kategorien, Tabellenköpfe der Landing | – |
| mono | JetBrains Mono | 12.5 / 1.4 (Knoten 11.5) | 450–500 | 0 | Formen, Code | `ff="monospace"` |

Regeln:

- **Die Display-Schrift trägt nur:** Landing-Überschriften (h1, h2), Seitentitel der App,
  Dialog- und Leerzustand-Titel, Preise, das Leitwort einer Notiz. Nie in Buttons, Navigation,
  Tabellen, Feldern, Knoten und nie für Ergebniszahlen eines Trainings (Entscheidung 15.8).
- Sie steckt in einem Token (`--bd-font-display`). Gefällt sie später nicht, ersetzt man den Wert
  durch `Inter` mit Gewicht 650 und Laufweite −0.03em; sonst ändert sich nichts.
- Versalien nur in der Rolle „overline“. Status und Marken in Satzschreibung (Wireframe 4.7).
- Zahlen in Tabellen, Kennwerten und Metern mit `font-variant-numeric: tabular-nums`.
- Fraunces liegt als ein fester Schnitt vor (Gewicht 500, optische Größe 96, SOFT 60, WONK 0).
  Unter 15 px nicht verwenden.

### 3.4 Abstände

Mantine-Standard bleibt (`xs` 10, `sm` 12, `md` 16, `lg` 20, `xl` 32), dazu die Regeln aus dem
Wireframe 5.1. Neu für Seitenrhythmus:

| Token | px | Verwendung |
|---|---|---|
| `--app-page-pad` | 16 → 32 ab `sm` | Seitenrand |
| `--app-section-gap` | 32 | zwischen Abschnitten einer Seite |
| `--app-header-gap` | 24 | Seitenkopf ↔ Inhalt |
| `--app-header-h` | 56 | Kopf der App |
| `--app-toolbar-h` | 52 | schwebende Werkzeugleiste |
| `--app-float` | 10 (Telefon 6) | Abstand schwebender Panels und Leisten zum Rand |
| Landing `2xl` / `3xl` | 48 / 104 | Blöcke / Abschnitte (`4.5rem` Telefon, `6.5rem` ab 48 rem) |

### 3.5 Radius

`theme.radius = { xs: 6, sm: 8, md: 10, lg: 16, xl: 24 }`, `defaultRadius: 'md'`.

| Token | px | Verwendung |
|---|---|---|
| `xs` | 6 | Form-Chips am Knoten, Inline-Code, Marke |
| `sm` | 8 | Menüeinträge, Tooltips, Zeilen der Palette, Daumen im Segment |
| `md` | 10 | Buttons, Felder, Segment, Toast, Notiz hat keinen |
| `lg` | 16 | Karten, Panels, Menüs, schwebende Leisten, Tabellen-Karte |
| `xl` | 24 | Dialoge, Drawer (Innenkante), Bottom-Sheet (oben) |
| Pille | 999 | Schritt-Leiste, Meter, Avatare |
| Knoten | 14 | nur die Schicht auf der Fläche (`LayerNode.module.css`) |

Verschachtelt gilt: innerer Radius = äußerer minus Abstand (Karte 16 mit 12 px Innenabstand →
Vorschau 10; Segment 10 → Daumen 7).

### 3.6 Tiefe

Die Schatten sind Variablen, weil sie im Dunkeln anders sein müssen; `theme.shadows` verweist
darauf.

| Stufe | Mantine | Hell | Dunkel | Verwendung |
|---|---|---|---|---|
| 0 | – | keine | keine | Tabellen in Karten, Wells, Notiz |
| 1 | `xs` | `0 1px 2px rgb(28 27 46 / 5%), 0 1px 1px rgb(28 27 46 / 3%)` | `0 1px 2px rgb(0 0 0 / 40%)` | Karten, Sekundär-Buttons |
| 2 | `sm` | `0 1px 2px rgb(28 27 46 / 4%), 0 8px 20px -8px rgb(28 27 46 / 12%)` | `0 1px 2px rgb(0 0 0 / 40%), 0 8px 20px -8px rgb(0 0 0 / 60%)` | Knoten, schwebende Leisten und Panels, Aktionsleiste |
| 3 | `md`, `lg` | `0 2px 4px rgb(28 27 46 / 4%), 0 18px 40px -12px rgb(28 27 46 / 18%)` | `0 2px 4px rgb(0 0 0 / 40%), 0 18px 40px -12px rgb(0 0 0 / 70%)` | Menüs, Popover, Toast, angehobene Karte |
| 4 | `xl` | `0 4px 8px rgb(28 27 46 / 5%), 0 32px 72px -16px rgb(28 27 46 / 28%)` | `0 4px 8px rgb(0 0 0 / 40%), 0 32px 72px -16px rgb(0 0 0 / 80%)` | Dialoge, Drawer, Sheet, gezogene Schicht |
| Hauptaktion | – | `inset 0 1px 0 rgb(255 255 255 / 16%), 0 1px 2px rgb(47 41 194 / 28%), 0 6px 14px -6px rgb(47 41 194 / 42%)` | `inset 0 1px 0 rgb(255 255 255 / 14%), 0 1px 2px rgb(0 0 0 / 50%), 0 6px 16px -6px rgb(74 66 220 / 60%)` | nur der gefüllte Button |

Im Dunkeln trägt die Helligkeit der Fläche die Tiefe (Seite < Fläche < erhöht), der Schatten hilft
nur.

### 3.7 Linien und Ringe

| Art | Wert | Wo |
|---|---|---|
| Haarlinie | 1 px `--bd-line` | Karten, Trenner, Kopf |
| Kontur | 1 px `--bd-line-strong` | Sekundär-Buttons, obere Linie der Register und Notizen |
| Feldlinie | 1 px `--bd-line-field` | Felder, Checkbox, Radio (die einzige Linie mit 3:1) |
| Fokus | 2 px `--app-focus-ring`, 2 px Abstand | alles Fokussierbare (wie heute) |
| Feld-Fokus | Rand in Ringfarbe + `0 0 0 3px` Ringfarbe 20 % | Felder zusätzlich |
| Auswahl | `0 0 0 1px` Ring + `0 0 0 5px` Ring 18 % | gewählter Knoten, gewählte Auswahlkarte, empfohlener Tarif |
| Fehler am Knoten | wie Auswahl, in `red-text`, Hof 14 % | Knoten mit Fehler |

### 3.8 Bewegung

| Token | Wert | Verwendung |
|---|---|---|
| `--bd-ease` | `cubic-bezier(0.22, 0.8, 0.24, 1)` | alles, was erscheint oder reagiert |
| `--bd-ease-in` | `cubic-bezier(0.5, 0, 0.9, 0.4)` | schließen, verlassen (Dauer × 0,7) |
| `--bd-ease-inout` | `cubic-bezier(0.6, 0, 0.2, 1)` | bewegen: Schritt-Marke, Umsortieren |
| `--bd-t1` | 120 ms | Hover, Druck, Fokus |
| `--bd-t2` | 200 ms | Menü, Tooltip, Tab, Toast, Absetzen |
| `--bd-t3` | 320 ms | Drawer, Dialog, Sheet, Seitenwechsel, Verbindung zeichnen |
| `--bd-t4` | 520 ms | Erfolg, Kennzahl zählt hoch |

Wege: 1–2 px (Hover), 8 px (Menü, Toast, gestaffelte Karten), 12 px (Seite), 24 px (Drawer),
100 % (Sheet). Mehr in Abschnitt 7.

### 3.9 Umsetzung in `theme.ts`

Der Prototyp (`prototype/prototype.patch`, Datei `frontend/src/theme.ts`) enthält genau das; hier
die Zielform. Was heute in `theme.ts` steht (Anchor unterstrichen, Notification `role="status"`,
Drawer/Modal mit `safe-area`), bleibt.

```ts
const stone: MantineColorsTuple = ['#faf8f4', '#f3f0e9', '#eeeae2', '#e9e5dc', '#d5d0c4',
  '#b7b2a8', '#8f8a80', '#64617a', '#45435a', '#1c1b2e'];
const ink: MantineColorsTuple = ['#eeedf6', '#c9c7d9', '#a19fb5', '#77758f', '#313143',
  '#272735', '#20202d', '#191923', '#111119', '#0c0c13'];

export const DIMMED_LIGHT = '#64617a';   // 5,6:1 auf Papier, 5,2:1 auf vertieft
export const DIMMED_DARK = '#a19fb5';    // 6,2:1 auf erhöht
export const ANCHOR_DARK = '#a9a4f7';    // 7,2:1 auf erhöht

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {
    '--bd-font-display': "Fraunces, 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
    '--bd-ease': 'cubic-bezier(0.22, 0.8, 0.24, 1)',
    '--bd-ease-in': 'cubic-bezier(0.5, 0, 0.9, 0.4)',
    '--bd-ease-inout': 'cubic-bezier(0.6, 0, 0.2, 1)',
    '--bd-t1': '120ms', '--bd-t2': '200ms', '--bd-t3': '320ms', '--bd-t4': '520ms',
    '--app-header-h': '56px', '--app-toolbar-h': '52px',
  },
  light: {
    '--bd-bg': stone[0], '--bd-surface': '#ffffff', '--bd-raised': '#ffffff',
    '--bd-sunk': stone[1], '--bd-hover': '#f5f2ec',
    '--bd-line': stone[3], '--bd-line-strong': stone[4], '--bd-line-field': stone[6],
    '--bd-text-2': stone[8], '--bd-accent-soft': '#eeedff', '--bd-accent-line': '#d2cffa',
    '--bd-edge': '#8c8798', '--bd-scrim': 'rgb(28 27 46 / 32%)',
    '--bd-e1': …, '--bd-e2': …, '--bd-e3': …, '--bd-e4': …, '--bd-btn-shadow': …,   // 3.6
    '--mantine-color-dimmed': DIMMED_LIGHT,
    '--mantine-color-placeholder': DIMMED_LIGHT,
    '--mantine-color-default-hover': '#f5f2ec',
    '--mantine-color-anchor': '#2f29c2',
    '--mantine-color-brick-text': '#2f29c2',
    '--mantine-color-brick-light': '#eeedff',
    '--mantine-color-brick-light-hover': '#e4e2ff',
    '--mantine-color-brick-light-color': '#2f29c2',
    …LIGHT_INK wie heute, red-filled wie heute,
  },
  dark: {
    '--bd-bg': ink[8], '--bd-surface': ink[7], '--bd-raised': ink[6],
    '--bd-sunk': ink[9], '--bd-hover': ink[5],
    '--bd-line': ink[4], '--bd-line-strong': '#3b3b4e', '--bd-line-field': ink[3],
    '--bd-text-2': ink[1], '--bd-accent-soft': '#23223f', '--bd-accent-line': '#3a3875',
    '--bd-edge': '#6e6c86', '--bd-scrim': 'rgb(5 5 10 / 56%)',
    '--bd-e1': …, …,
    '--mantine-color-dimmed': DIMMED_DARK,
    '--mantine-color-placeholder': DIMMED_DARK,
    '--mantine-color-default-border': '#3b3b4e',
    '--mantine-color-anchor': ANCHOR_DARK,
    '--mantine-color-brick-text': ANCHOR_DARK,
    '--mantine-color-brick-light': '#23223f',
    '--mantine-color-brick-light-hover': '#2b2a4d',
    '--mantine-color-brick-light-color': ANCHOR_DARK,
  },
});

export const theme = createTheme({
  primaryColor: 'brick',
  primaryShade: { light: 6, dark: 5 },
  colors: { brick, gray: stone, dark: ink },
  black: '#1c1b2e',
  white: '#ffffff',
  autoContrast: true,
  respectReducedMotion: true,
  defaultRadius: 'md',
  radius: { xs: rem(6), sm: rem(8), md: rem(10), lg: rem(16), xl: rem(24) },
  shadows: { xs: 'var(--bd-e1)', sm: 'var(--bd-e2)', md: 'var(--bd-e3)', lg: 'var(--bd-e3)', xl: 'var(--bd-e4)' },
  fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  fontFamilyMonospace: '"JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
  headings: {
    fontWeight: '650',
    sizes: {
      h1: { fontSize: rem(30), lineHeight: '1.15' },   // Seitentitel (Display über Klasse)
      h2: { fontSize: rem(22), lineHeight: '1.2' },    // Dialog-, Leerzustand-Titel (Display über Klasse)
      h3: { fontSize: rem(18), lineHeight: '1.3' },    // Abschnitt
      h4: { fontSize: rem(18), lineHeight: '1.3' },
      h5: { fontSize: rem(15), lineHeight: '1.35', fontWeight: '600' },   // Karte, Panel
      h6: { fontSize: rem(14), lineHeight: '1.4', fontWeight: '600' },
    },
  },
  other: { kpiSize: 48, kpiSizeHero: 72, headerHeight: 56, toolbarHeight: 52 },
  components: {
    Button: Button.extend({ classNames: { root: 'bd-button' } }),
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle', color: 'gray' } }),
    Badge: Badge.extend({ defaultProps: { tt: 'none', variant: 'outline', color: 'gray', radius: 'xs' } }),
    Paper: Paper.extend({ defaultProps: { radius: 'lg' } }),
    Card: Card.extend({ defaultProps: { radius: 'lg', withBorder: true } }),
    Title: Title.extend({ defaultProps: { textWrap: 'balance' } }),
    Menu: Menu.extend({ defaultProps: { radius: 'lg', shadow: 'md' } }),
    Popover: Popover.extend({ defaultProps: { radius: 'lg', shadow: 'md' } }),
    Tooltip: Tooltip.extend({ defaultProps: { radius: 'sm' } }),
    SegmentedControl: SegmentedControl.extend({ defaultProps: { radius: 'md' } }),
    Tabs: Tabs.extend({ classNames: tabsClasses }),        // Register, 4.3
    Alert: Alert.extend({ classNames: noteClasses }),      // Notiz, 4.5
    Modal: Modal.extend({ defaultProps: { radius: 'xl', shadow: 'xl' }, … }),
    Drawer: Drawer.extend({ defaultProps: { shadow: 'xl' }, … }),
    …Anchor, Notification wie heute,
  },
});
```

Bis `PageHeader` da ist (Plan, Schritt 6), sind die Seitentitel noch `<Title order={2}>`. In der
Zwischenzeit setzt der erste Schritt `h2` auf 30 px und gibt `.mantine-Title-root[data-order='2']`
die Display-Schrift; mit `PageHeader` wandern beide Regeln dorthin.

In `global.css` kommen dazu: die `@font-face`-Regeln (Abschnitt 10), `body { background-color:
var(--bd-bg) }`, die Regeln für Buttons, Felder, Papier, Menü, Drawer, Notification und die
Fläche aus `prototype/new-files/src/atelier.css` (dort als ein Block; im Ziel verteilt auf
`global.css` und die Module der Komponenten).

### 3.10 Umsetzung in `landing.css`

Die Landing hat eigene Variablennamen; sie bekommen die Werte der App:

| `landing.css` | Hell | Dunkel | Rolle der App |
|---|---|---|---|
| `--bg` | `#faf8f4` | `#111119` | Seite |
| `--surface` (neu) | `#ffffff` | `#191923` | Fläche |
| `--bg-soft`, `--tint` | `#f3f0e9` | `#191923` / `#0c0c13` | vertieft |
| `--text` | `#1c1b2e` | `#eeedf6` | Text |
| `--muted` | `#45435a` | `#c9c7d9` | Text 2 (Fließtext) |
| `--faint` (neu) | `#64617a` | `#a19fb5` | gedämpft (Bildunterschrift, Meta) |
| `--line`, `--tint-line` | `#e9e5dc` | `#313143` | Haarlinie |
| `--line-strong` | `#d5d0c4` | `#3b3b4e` | Kontur |
| `--accent` | `#3d36db` | `#4a42dc` | Akzent |
| `--accent-hover` | `#2f29c2` | `#615ae0` | Akzent Hover |
| `--accent-text` | `#2f29c2` | `#a9a4f7` | Akzent-Text |
| `--ok` (neu) | `#237133` | `#5fcf95` | Erfolg (Häkchen im Hero) |
| `--shadow` | Stufe 4 | Stufe 4 | Hero-Bild |
| `--shadow-soft` | Stufe 3 | Stufe 3 | Bilder, angehobene Karte |
| `--shadow-card` (neu) | Stufe 1 | Stufe 1 | Karten |
| `--shadow-button` (neu) | Hauptaktion | Hauptaktion | `.button` |
| `--font` | Inter, … | | |
| `--display` (neu) | Fraunces, … | | h1, h2, Preise, Schritt-Ziffern |
| `--mono` | JetBrains Mono, … | | Code |
| `--ease` (neu) | `cubic-bezier(0.22, 0.8, 0.24, 1)` | | |

Der Prototyp hängt diese Werte als Block ans Ende von `landing.css`; im Ziel ersetzen sie die
alten Werte an Ort und Stelle.

---

## 4. Komponenten

Bilder: [`10-bausteine-hell.webp`](images/10-bausteine-hell.webp),
[`11-bausteine-dunkel.webp`](images/11-bausteine-dunkel.webp), Vergleich alt/neu in
[`11b-tabs-badges-hinweise.webp`](images/11b-tabs-badges-hinweise.webp). Die Mockups zeigen Buttons
und Felder mit 34/40 px Höhe; in der App bleiben Mantines 36 (`sm`) und 42 (`md`). Nicht nachbauen.

### 4.1 Buttons

Rollen wie im Wireframe 4.1, neu ist nur das Aussehen.

| Rolle | Mantine | Aussehen | Hover | Druck |
|---|---|---|---|---|
| Primär | `variant="filled"` | Akzent, weiße Schrift 600, Schatten „Hauptaktion“ | brick-7, −1 px | `scale(0.98)`, Innenschatten |
| Sekundär | `variant="default"` | erhöht, Kontur, Schatten 1 | Hover-Fläche | `scale(0.98)` |
| Tertiär | `variant="subtle"` | nur Text in Akzent-Text | Akzent hell | – |
| Symbol | `ActionIcon variant="subtle" color="gray"` | ohne Rahmen, Symbol in Text 2 | Hover-Fläche | – |
| Destruktiv | `color="red"` filled, nur im Bestätigungsdialog | red-8 | red-9 | – |
| Deaktiviert | – | vertieft, gedämpfte Schrift, kein Schatten; Grund im Tooltip | – | – |

- Größen: `md` (42 px) in Seitenköpfen, Werkzeug- und Aktionsleisten; `sm` (36 px) in Karten,
  Formularen, Dialogen; `compact-sm` nur in Tabellenzeilen.
- `variant="light"` ist keine Aktions-Variante mehr (Wireframe 4.1). Vor dem Umbau stand sie
  157-mal im Code (Buttons wie „Im Editor öffnen“, „Daten importieren“, „Schritt hinzufügen“, dazu
  Badges und Symbol-Buttons); seit der Durchsicht (Umsetzungsplan, Schritt 12) sind alle
  Aktions-Buttons Sekundär oder Tertiär. `light` bleibt nur für Auswahl-Chips (die Vorgaben der
  Entscheidungsschwelle) und die gedrückten Umschalter Versionen · Kommentare.
- Symbol-Buttons stehen in Leisten ohne eigenen Rahmen; gehören mehrere zusammen (Zoom), teilen
  sie sich eine „Insel“: erhöht, Haarlinie, Radius 14, Schatten 2, Innenabstand 3–5 px.
- Lade-Zustand: Ring im Button, Breite bleibt gleich.

CSS (aus dem Prototyp):

```css
.bd-button { font-weight: 600; letter-spacing: -0.003em;
  transition: background-color var(--bd-t1) var(--bd-ease), box-shadow var(--bd-t2) var(--bd-ease),
              transform var(--bd-t1) var(--bd-ease); }
.bd-button[data-variant='filled']:not([data-disabled], :disabled) { box-shadow: var(--bd-btn-shadow); }
.bd-button[data-variant='default'] { box-shadow: var(--bd-e1); }
.bd-button:active:not([data-disabled], :disabled) { transform: scale(0.98); }
```

### 4.2 Felder

- Höhe 36 px (`sm`), Radius 10, Fläche weiß bzw. erhöht, **Feldlinie** `--bd-line-field`.
  Das ist bewusst die kräftigste Linie der Oberfläche (3,4:1 hell, 3,6:1 dunkel); heute hat der
  Feldrand 1,5:1.
- Fokus: Rand in der Ringfarbe plus `box-shadow: 0 0 0 3px` Ringfarbe 20 %. Der normale Fokusring
  bleibt zusätzlich für Tastatur.
- Fehler: Rand `red-text`, Text darunter in `red-text` 12/500. Nie als Toast.
- Deaktiviert oder nur lesbar: vertiefte Fläche, Kontur, gedämpfter Text, Schloss-Symbol rechts.
- Beschriftung über dem Feld (13/550), ein Satz Hilfe darunter (12, gedämpft), wie Wireframe 4.6.
- Platzhalter in der gedämpften Farbe (4,5:1 erfüllt), nicht heller.
- Checkbox, Radio: 18 px, Rand Feldlinie, gewählt Akzent. Schalter: Spur Feldlinie (aus) bzw.
  Akzent (an). In Listen mit vielen Schaltern (Schritte der Aufbereitung) Größe `xs`.
- Auswahl-Karten (Datensatz im Training): Karte Radius 14, gewählt mit Auswahlring und Akzent hell
  45 %.
- Umsetzung: `[data-mantine-color-scheme] .mantine-Input-wrapper[data-variant='default'] {
  --input-bd: var(--bd-line-field); }` (die Spezifität braucht es, Mantine setzt die Variable mit
  `[data-mantine-color-scheme] .m_…[data-variant]`).

### 4.3 Register und Segment

Zwei Muster, klar getrennt:

- **Register** = Abschnitte einer Seite (Ergebnisseite: Verlauf · Bewertung · Erklärung ·
  Dateien · Protokoll; Meine Netze: Meine · Mit mir geteilt). Ruhiger Text, der an einer Linie
  hängt: Linie 1 px Kontur **über** der Reihe, Einträge 14/500 in gedämpft, Abstand 26–28 px,
  aktiv in Textfarbe mit einem 2-px-Strich in **Tinte** (nicht Indigo) auf der Linie, so breit wie
  das Wort. Zähler als kleine Hochzahl (11/500, gedämpft). Keine Symbole. Gewicht bleibt gleich
  (kein Springen).
- **Segment** = Ansichten innerhalb eines Panels oder einer Leiste (Eigenschaften · Kommentare ·
  Versionen; Hell · Dunkel · Auto; Datenquelle im Wizard). `SegmentedControl`: Spur vertieft,
  Radius 10, Daumen erhöht mit Schatten 1.

Umsetzung Register: `Tabs.extend({ classNames })` mit einem Modul `Tabs.module.css`; der Prototyp
zeigt die Regeln (Abschnitt „register“ in `atelier.css`). Mantines Linie unter der Liste
(`::before`) entfällt, `--tabs-list-border-width: 0`.

### 4.4 Status

Ein **Ring-Zeichen** (16 px, Strich 1,25 px) und ein **Wort** (12,5/550, Textfarbe). Kein
Behälter, keine Füllung. Farbe steckt im Zeichen; nur bei Fehlern auch im Wort.

| Status | Zeichen | Farbe des Zeichens | Wort |
|---|---|---|---|
| Wartet | gepunkteter Ring mit Uhrzeigern | gedämpft | Text |
| Läuft | Ring mit Fortschrittsbogen (Anteil der Epochen), dahinter Kontur | Akzent-Text | Text, dahinter „Epoche 4/30“ gedämpft |
| Fertig / Gültig / Bereit | Ring mit Haken | Erfolg | Text |
| Fehlgeschlagen / Problem | Ring mit Ausrufezeichen | Fehler | Fehler |
| Gestoppt | Ring mit Quadrat | gedämpft | Text |
| Hinweis | Ring mit „i“ | Text 2 | – |
| Warnung | Dreieck mit Ausrufezeichen | Warnung | – |

Neue Bausteine: `StatusGlyph` (`kind`, `progress?`, `size = 16`; SVG, `aria-hidden`) und
`StatusLabel` (`kind`, Text, `detail?`). `StatusLabel` ersetzt die Status-`Badge`s: Trainings in
Liste, Drawer und Ergebnisseite, „Gültig · 421,6 Tsd. Parameter“ in der Werkzeugleiste (dort als
Button, Hover unterstreicht), „OK“ an den Schritten der Aufbereitung, Bereitschaft.
Dasselbe Zeichen trägt die Schritt-Leiste (5.1) und der Lade-Ring. Das ist die eine
Zeichensprache für „wie weit ist es“.

Farben der Tabelle 4.7 im Wireframe ändern sich dadurch: „Läuft“ nutzt den Akzent statt Blau,
„Wartet“ ist gedämpft statt Gelb (Gelb bleibt der Warnung).

### 4.5 Marke und Kennwert-Zeile

- **Kennwerte** („12 Schichten · geteilt · geändert vor 2 Std.“) sind eine Textzeile in „meta“,
  getrennt mit „ · “. Keine Pillen.
- **Marke** (`Badge` im neuen Standard) nur, wo ein Umriss etwas leistet: Rolle („Bearbeiten“),
  Tarif neben dem Namen, ein entfernbarer Filter. Höhe 20 px, Radius 6, 1 px Kontur innen, keine
  Füllung, 11,5/500 in Text 2. Größer (26 px, Radius 8) für Filter mit ×.
- Train/Val/Test in der Datentabelle: Text in „overline“ ohne Fläche; „Train“ gedämpft, „Val“ und
  „Test“ in `orange-text` bzw. `grape-text`.

### 4.6 Notiz und Toast

- **Notiz** (ersetzt `Alert`): eine Randbemerkung zwischen zwei Haarlinien, oben Kontur, unten
  Haarlinie, kein Kasten, keine Fläche. Aufbau: Zeichen (4.4) · **Leitwort** in der Display-Schrift
  (15,5/500, Textfarbe; bei Fehlern in Fehlerfarbe) · ein Satz in Text 2 (13,5/1.5) · höchstens
  eine Aktion rechts: als unterstrichener Link in Akzent-Text, bei Fehlern als Sekundär-Button
  („Erneut versuchen“). Technische Details eingeklappt darunter („▸ Details: HTTP 502“).
  Mehrere Notizen untereinander teilen sich die Linien.
- Mantine: `Alert` bekommt über `classNames` den Notiz-Stil; `title` wird das Leitwort, `icon` das
  Zeichen. Wo heute kein `title` gesetzt ist, steht der Text ohne Leitwort; nach und nach ergänzen
  („Bereit.“, „Anderes Netz.“, „Keine Antwort.“).
- **Toast** (`Notification`): ein kleines Blatt. Erhöht, Haarlinie, Radius 10, Schatten 3,
  Zeichen ohne Kreisfläche, Text 13,5, Link unterstrichen. Kein farbiger Balken links. Regeln für
  Ort und Dauer wie Wireframe 4.4.

### 4.7 Karten und SectionCard

- Karte: weiß auf Papier, Haarlinie, Radius 16, Schatten 1, Innenabstand 20 (`lg`).
- Anklickbare Karte (Netz, Beispiel): Hover hebt 2 px, Schatten 3, Rand in Akzent-Linie.
- `SectionCard`: Kopf (Titel „h2“, ein Satz gedämpft, **eine** Aktion rechts), Körper, optional
  Fuß auf leicht vertiefter Fläche (Fläche mit 45 % vertieft gemischt) mit Haarlinie oben.
  Gefahrenzone: Titel in Fehlerfarbe, Aktion als Umriss in Rot.
- Kennzahl-Karte: Zahl in „kpi“, darunter der Name der Metrik in „meta“, ein Satz darunter. Auf
  der Ergebnisseite steht die Hauptkennzahl ohne Karte direkt auf dem Papier (5.5).
- Meter: Höhe 8 px, Spur vertieft, Füllung Akzent, Pille. Ab 80 % Warnung, ab 100 % Fehler, immer
  mit Zahl daneben.

### 4.8 Tabelle

Nur waagerechte Haarlinien, keine senkrechten. Kopf in „meta“ (12/550, gedämpft), kein grauer
Balken. Zeile 44–48 px, Name 600, zweite Zeile „meta“. Zahlen rechtsbündig mit Tabellenziffern.
Hover: Hover-Fläche. Auswahl: Akzent hell 60 % und 3 px Akzent an der linken Kante. Letzte Spalte
⋯. Die Tabelle sitzt in einer Karte (Radius 16). Telefon: gestapelte Zeilen wie Wireframe 4.5.

### 4.9 Leer, Laden, Fehler

- **Leer** (`EmptyState`): eine feine Strichzeichnung (zwei Bricks, einer gestrichelt mit „+“,
  Strich 1,25 px in Feldlinie; keine getönte Kachel), Titel in „dialog“ (Display 22), ein Satz,
  eine Hauptaktion, optional ein Tertiär-Link „Wie geht das?“. Führt zum nächsten Schritt.
- **Laden**: Skelette in der Form des Inhalts (gleiche Größe wie die Karte), Fläche vertieft,
  Puls über `opacity`. Erscheinen nach 150 ms. Lade-Ring im Button bei Aktionen.
- **Fehler**: Notiz an der Stelle, wo es schiefging; für eine ganze Liste der Fehler-Leerzustand
  (Zeichen „!“ 26 px, Titel Display 18, ein Satz, Sekundär „Erneut versuchen“).

### 4.10 Dialog, Drawer, Sheet, Menü

- Dialog: Radius 24, Schatten 4, Haarlinie, Titel in „dialog“ (Display 22), kein Symbol-Kachel
  neben dem Titel. Fuß fest: „Abbrechen“ (Ghost) links neben der Hauptaktion rechts, auf leicht
  vertiefter Fläche.
- Drawer: rechts 560 px (Training), Innenkante Radius 24, Schatten 4, Schleier `--bd-scrim`.
  Schwebend mit 10 px Abstand zum Rand, wo der Editor sichtbar bleiben soll (Training);
  randbündig für Seitenpanels auf kleinen Bildschirmen.
- Sheet (Telefon): oben Radius 24, Griff 36 × 4 px in Kontur, Fuß fest über der Navigation.
- Menü, Popover: erhöht, Haarlinie, Radius 16, Schatten 3, Innenabstand 6, Einträge Radius 8,
  Höhe 36, Symbol 16 px gedämpft. Konto-Menü wie Wireframe 1.3: Name und Tarif, ein dünner Meter
  mit „10 von 60 CPU-Min.“, wartende Freigaben als Zahl in Akzent-Text („2 warten“), keine Pille.
- Tooltip: Tinte auf Hell bzw. hell auf Dunkel, Radius 8, 12/500.

---

## 5. Layout und Seitenvorlagen

Die fünf Vorlagen des Wireframes (Abschnitt 2) bleiben mit ihren Breiten. Dieses Kapitel sagt, wie
sie aussehen. Bilder: `13` bis `17`.

### 5.1 App-Shell

Bild [`13-ablauf-1-2-daten-netz.webp`](images/13-ablauf-1-2-daten-netz.webp) (echte App, Prototyp),
Zustände in [`19-flow-der-weg.webp`](images/19-flow-der-weg.webp).

**Kopf (56 px):** Fläche weiß, unten Haarlinie, kein Schatten. Von links: Logo (Zeichen 28 px +
„Brick DNN“ 16/700) · Netz-Umschalter (Name 14/600 + ▾, Ghost-Button, höchstens 220 px, kürzt
mit …) · **Schritt-Leiste** · rechts Hilfe „?“ (Symbol-Button) · Konto (Avatar 30 px + ▾).
Gäste: „Anmelden“ (Ghost) und „Kostenlos registrieren“ (Primär, `sm`). GitHub, Sprache und Design
stehen für Angemeldete im Hilfe- bzw. Konto-Menü (Wireframe 1.1, 1.3), für Gäste bleiben Sprache
und Design im Kopf.

**Schritt-Leiste:** eine eingelassene Spur (vertieft, Pille, Innenabstand 3 px). Jeder Schritt:
Zeichen 18 px + Name 13,5/550, Höhe 32 px, Pille. Zwischen den Schritten ein 12-px-Strich in
Kontur (nach einem erledigten Schritt in Erfolg, 55 %).

| Zustand | Zeichen | Text | Zusatz |
|---|---|---|---|
| offen | Ziffer im Ring (Feldlinie) | Text 2 | – |
| hier (aktive Seite) | gefüllter Akzent-Punkt mit weißer Ziffer | Textfarbe, auf heller Marke mit Schatten 1 | – |
| erledigt | Ring mit Haken (Erfolg) | Text 2 | – |
| läuft | Fortschrittsbogen (Akzent-Text) | Text 2 | „Epoche 4/30“ gedämpft |
| blockiert | Ring mit „!“ (Fehler) | Textfarbe | „1 Problem“ in Fehlerfarbe |
| Ergebnisse | wie offen/hier | | Anzahl der Trainings, „1 neu“ in Akzent-Text nach einem Abschluss |

„Hier“ und ein Zustand können zusammenfallen (Netz ist aktiv und hat einen Fehler): dann trägt die
Marke das Fehler-Zeichen statt des Akzent-Punkts. Die helle Marke ist ein Element, das beim
Wechsel gleitet (7.2). Unter 1100 px zeigen die nicht aktiven Schritte nur ihr Zeichen (Name im
Tooltip und für Screenreader).

Semantik: `<nav aria-label="Schritte">` mit Links, der aktive mit `aria-current="step"`; der
Zustand steht als Text im Namen des Links („Training, läuft, Epoche 4 von 30“).

**Telefon:** Kopf 56 px: Logo-Zeichen · Netz-Umschalter · Konto (Gäste: „Registrieren“). Unten die
vier Schritte als Navigation (Symbol 20 px + Name 11/550; aktiv: Akzent hell als Fläche und
Akzent-Text; erledigt: 7-px-Punkt in Erfolg; läuft: kleiner Bogen). Darüber, wo die Ansicht eine
hat, die **Aktionsleiste** (5.2). Kein ☰-Menü.

### 5.2 Bausteine aus Phase 2

Ort: `src/components/layout/`. Einmal bauen, direkt in diesem Stil (Bilder `10`, `16`).

| Baustein | Props (Vorschlag) | Aussehen |
|---|---|---|
| `PageShell` | `template: 'list' \| 'detail' \| 'settings' \| 'flow'`, `children` | `Container` mit der Breite der Vorlage (1140 / 1320 / 1140 / 720), Rand `--app-page-pad`, oben 32 px, unten 64 px; Telefon: unten zusätzlich Platz für Aktionsleiste und Navigation |
| `PageHeader` | `title`, `sentence?`, `primary?`, `back?: { label, to }`, `meta?`, `status?` | optional Zurück-Zeile (13/500, gedämpft, ‹); `Title order={1}` in „title“ (Display 30, Telefon 26); ein Satz in „body“ gedämpft; Hauptaktion rechts unten bündig (`md`); Abstand zum Inhalt 24 px |
| `SectionCard` | `title`, `description?`, `action?`, `footer?`, `tone?: 'danger'` | 4.7 |
| `EmptyState` | `title`, `text`, `action`, `secondary?`, `art?: 'bricks' \| 'error'` | 4.9 |
| `ActionBar` | `primary`, `secondary?: []`, `more?: []`, `sticky?` | Desktop: Reihe in der Seite, Primär zuerst, ⋯ ganz rechts. Telefon (`sticky`): schwebt 10 px über der Navigation, erhöht, Haarlinie, Radius 16, Schatten 3, Primär füllt die Breite, daneben höchstens zwei Symbol-Buttons |
| `StatusLabel`, `StatusGlyph` | 4.4 | gehören in dieselbe Lieferung, weil Listen und Köpfe sie brauchen |

### 5.3 Listenseite (Meine Netze, Trainings, Agenten-Aktivität)

Bild [`16-listen-einstellungen.webp`](images/16-listen-einstellungen.webp) (oben links), Telefon in
`17`.

- `PageHeader` („Meine Netze“, ein Satz, Primär „Neues Netz“).
- Werkzeugzeile: Register links (Meine³ · Mit mir geteilt¹), rechts Suche (`sm`, 220 px, Kürzel
  „/“) und Sortierung als Ghost-Button. Eine Linie: die Linie der Register.
- **Netz-Karte** (Wireframe 2.1): oben eine Vorschau des Netzes (118 px, vertiefte Fläche mit
  Punktraster, die Schichten als kleine weiße Plättchen mit Kategorie-Marke, verbunden); darunter
  Name („h3“), Kennwert-Zeile („12 Schichten · geändert vor 2 Std.“), rechts das beste Training
  als Zahl in „kpi“ (Inter 600, 22 px), darunter der Name der Metrik und „bestes Training“, oder
  „noch nicht trainiert“; Fuß: „Öffnen“ (Sekundär `sm`)
  und ⋯. Die ganze Karte ist anklickbar (Hover hebt sie).
- Letzte Kachel gestrichelt: „Aus einem Beispiel beginnen“. Leer: `EmptyState` mit derselben
  Aktion als Primär.
- Trainings als Tabelle (4.8) mit `StatusLabel`; Filter in einer Zeile darüber, auf dem Telefon im
  Sheet. Agenten-Aktivität als Tabelle bzw. Zeitleiste in einer Karte.

### 5.4 Editor-Seite

Abschnitt 6.

### 5.5 Detailseite: Trainings-Ergebnis `/runs/:id`

Bild [`15-ablauf-4-5-ergebnisse-nutzen.webp`](images/15-ablauf-4-5-ergebnisse-nutzen.webp), dunkel
in `18`, Telefon in `17`. Aufbau wie Wireframe 2.2:

1. Zurück-Zeile „‹ Alle Trainings von „Small CNN (MNIST)““.
2. Titel in „title“ („Small CNN (MNIST) · Training 3“), rechts `StatusLabel` („Fertig · vor 2
   Std.“); darunter Kennwert-Zeile („MNIST · 6 Epochen · 2 Min. 22 s · 4,8 CPU-Min.“).
3. **Die Hauptkennzahl** direkt auf dem Papier: 72 px in „kpi“ (Inter 600, Tabellenziffern;
   „98,6 %“), darunter der Name ihrer Metrik („Testgenauigkeit“, 16/550, Text 2), darunter ein
   Satz in „read“ („2 958 der 3 000 Testbilder richtig erkannt.“). Rechts vier Nebenwerte als
   ruhige Zeile (Wert 18/600, der Name in „meta“ darunter): Val-Genauigkeit, Val-Verlust, Beste
   Epoche, Parameter. Keine Kacheln.
4. `ActionBar`: Vorhersagen (Primär) · Gewichte (.pt) · Code (.py) · Ins Netz laden · ⋯.
5. Register: Verlauf · Bewertung · Erklärung · Dateien³ · Protokoll.
6. Inhalt 2/3 + 1/3: Diagramm-Karte (Titel, Legende rechts, Haarlinien-Raster, Fläche unter der
   Trainingskurve mit 8 % Deckkraft, die beste Epoche als gestrichelte Senkrechte mit Beschriftung)
   und eine Karte „Kennzahlen“ als Definitionsliste mit Haarlinien, darunter eine Notiz („Die
   Gewichte von Epoche 4 wurden behalten …“).

„Vorhersagen“ öffnet ein Panel rechts (480 px, Bild `15` rechts): Segment (Zeichnen · Bild
hochladen · Datei), Eingabe, Antwort groß in der Display-Schrift mit Sicherheit, Balken je Klasse
(die höchste in Akzent), eine Notiz mit Link zur Erklärung.

Fehlgeschlagenes Training: statt der Kennzahl eine Fehler-Notiz mit Leitwort, darunter „Fehler
ansehen“ (Sekundär) und „Erneut starten“ (Primär).

### 5.6 Ablauf: Training als drei Schritte

Bild [`14-ablauf-3-training.webp`](images/14-ablauf-3-training.webp). Wie Wireframe 2.4, im Panel
rechts (540–560 px, schwebend, Radius 24) bzw. Vollbild auf dem Telefon.

- Kopf: „Training“ („meta“) über dem Netznamen (Display 22), ✕ rechts.
- Stepper: drei Punkte in der Zeichensprache aus 4.4 (hier, erledigt, offen), verbunden mit
  Haarlinien, die sich in Erfolg füllen. Telefon: derselbe Stepper, Namen gekürzt.
- Schritt 1 „Daten“: Frage als „h2“ („Womit soll das Netz lernen?“), drei Auswahl-Karten (die
  passende vorgewählt mit „passt zu Ihrem Netz (1×28×28)“ in Erfolg), eine Notiz mit dem
  Prüfergebnis („Bereit. 10 Klassen, 60 000 Bilder …“), darunter weitere mitgelieferte Datensätze
  als ruhige Liste (unpassende mit Grund).
- Schritt 2 „Einstellungen“: drei Felder (Epochen, Lernrate, Batchgröße), darunter aufklappbare
  Zeilen „Erweitert“ und „Suche“ mit der aktuellen Wahl als Kennwert rechts.
- Schritt 3 „Prüfen & starten“: Zusammenfassung als Definitionsliste, Notiz („Sie können das
  Fenster schließen …“).
- **Fester Fuß** in allen Schritten: links die Kosten („≈ 0,5 CPU-Min. · noch 50 Min. diesen
  Monat“, der Wert 600), rechts „Zurück“ (Ghost) und die Hauptaktion („Weiter ›“ bzw. „▷ Training
  starten“). In Schritt 1 zusätzlich „Direkt starten“ (Tertiär).
- **Läuft:** dasselbe Panel: Epoche groß (Display 44, „4 / 6“), Meter, Restzeit; drei Nebenwerte;
  die Kurve wächst; Fuß: „Stoppen“ (Tertiär, links) und „Ergebnisse ansehen ›“ (Primär).

### 5.7 Einstellungen `/settings`

Bild [`16-listen-einstellungen.webp`](images/16-listen-einstellungen.webp) (oben rechts), dunkel in
`18`, Telefon in `17`.

- `PageHeader` „Einstellungen“ ohne Aktion.
- Links Abschnitts-Navigation (220 px), ohne Kasten auf dem Papier: Gruppen-Überschriften in
  „overline“ („Konto“, „Agenten“), Einträge 36 px hoch mit Symbol 16 px; der aktive Eintrag ist
  eine weiße Fläche mit Schatten 1 und Symbol in Akzent-Text. Reihenfolge: Profil · Sicherheit ·
  Tarif & Verbrauch · API & Agenten (mit „2 warten“) · Aktivität · — · Ihre Daten · Konto löschen
  (rot).
- Rechts je Abschnitt eine oder mehrere `SectionCard`s. **Tarif & Verbrauch:** Kopf mit Tarifname
  und Rücksetzdatum, Aktion „Tarife vergleichen“ (die einzige gefüllte); zwei Verbrauchswerte
  nebeneinander, jeder als Zahl in der Display-Schrift (34 px) mit „von 60 CPU-Min.“ und Meter;
  eine Notiz „Noch etwa 12 Trainings wie das MNIST-CNN in diesem Monat“ (das beste
  Verkaufsargument, Audit); Fuß: Monatsbudget. Darunter „Verbrauch in diesem Monat“ als Tabelle.
- Telefon: Liste der Abschnitte als erste Ebene, jeder Abschnitt eine eigene Ansicht mit
  „‹ Einstellungen“; die Hauptaktion des Abschnitts in der Aktionsleiste.
- Umgesetzt mit Plan-Schritt 8. Abweichend: die Verbrauchszahlen in Inter 600 statt in der
  Display-Schrift (Entscheidung 15.8); „2 warten“ bei „Aktivität“, wo die Freigaben entschieden
  werden, nicht bei „API & Agenten“ (auch im Konto-Menü, Wireframe 1.3).

---

## 6. Arbeitsfläche

Bilder: `13` (hell), `18` (dunkel), beide echte App mit Prototyp. Dateien:
`builder/LayerNode.module.css`, `Palette.module.css`, `Toolbar.tsx`, `BuilderPage.tsx`,
`flow.ts`, `NetworkViewer.tsx`, `global.css`.

### 6.1 Fläche

Hintergrund „vertieft“ (`#f3f0e9` / `#0c0c13`), Punktraster 20 px mit Punkten in Tinte 16 %
(dunkel: hell 12 %). Die Fläche läuft unter Panels und Leiste durch; Kopf, Leiste und Panels
liegen als Karten darüber.

### 6.2 Knoten (Schicht)

| Teil | Wert |
|---|---|
| Karte | 220 px breit, erhöht, Haarlinie (dunkel: Kontur), Radius 14, Schatten 2; Hover Schatten 3 |
| Kopf | kein getönter Balken, keine Trennlinie. „Brick“-Marke 14 × 9 px, Radius 3, in der Kategorie-Farbe mit 1,5 px dunklerer Unterkante (das Logo im Kleinen); Name Inter 13,5/600 |
| Zusammenfassung | eine Zeile 12,5 in gedämpft, bündig mit dem Namen (eingerückt um die Marke) |
| Form | als Chip: JetBrains Mono 11,5/500, Fläche vertieft, Radius 6, Innenabstand 3 × 7 px, bündig mit der linken Kante der Marke |
| Parameter | rechts in Mono 11, gedämpft |
| Ports | 11 px, Ring 2,5 px in der Kategorie-Farbe, innen die Kartenfläche; Hover und beim Verbinden 135 % |
| Gewählt | Auswahlring (3.7) + Schatten 3 |
| Fehler | Fehlerring (3.7); das Warn-Symbol im Kopf bleibt, der Fehlertext unter der Zusammenfassung in `red-text` |
| Von anderen gewählt | wie heute Ring in der Farbe der Person, Namensschild darüber mit Radius 6 |
| Kernel, Modell-Ports | Formen bleiben (Raute, Ring); nur die Farben kommen aus den Rollen |

Die Form ist die wichtigste Angabe am Knoten und heute die kleinste. Als Chip auf vertiefter
Fläche wird sie zum ruhigen Blickfang, ohne lauter zu werden.

### 6.3 Verbindungen

- `smoothstep` bleibt (das Raster der Zeilen braucht rechte Winkel), aber mit
  `pathOptions: { borderRadius: 18 }`: aus Schaltplan-Ecken werden weiche Bögen.
- Strich 1,75 px in `--bd-edge`, runde Enden; Pfeilspitze 14 px in derselben Farbe.
- Hover und Auswahl: Farbe der Auswahl (`--app-focus-ring`: hell der Akzent, dunkel brick-3, weil
  brick-5 auf der dunklen Fläche unter 3:1 bleibt), 2,25 px. Fokus per Tastatur: wie heute
  Ringfarbe, 3 px.
- Kernel-, Modell- und Feature-Verbindungen behalten ihre Muster (gestrichelt, gepunktet, breiter)
  und Farben.
- „Daten fließen“ (Tour und laufendes Training): auf den Verbindungen des aktuellen Schritts
  wandern Punkte in Akzent (7.3). In Ruhe bewegt sich nichts.

### 6.4 Werkzeugleiste

Eine schwebende Karte (Radius 16, Schatten 2, 10 px Abstand zum Rand, 52 px hoch), **eine Zeile**:
links `StatusLabel` als Button („Gültig · 421,6 Tsd. Parameter“ bzw. „1 Problem ansehen“ in
Fehlerfarbe) und der Speicherstatus als Text („Gespeichert“); rechts Code · Teilen · ⋯ als
Ghost-Buttons ohne Rahmen, ein feiner Trenner, dann **Trainieren** (Primär). Verhalten bei wenig
Platz wie im Wireframe 2.3 (erst Symbole, dann ins ⋯; „Trainieren“ behält seinen Text). Der
Netzname steht ab `sm` im Kopf (Umschalter), auf dem Telefon in der Leiste.

### 6.5 Palette, Eigenschaften, Minimap, Zoom

- **Panels schweben:** Palette (230 px) und Eigenschaften (330 px) sind Karten mit Radius 16,
  Haarlinie und Schatten 2, 10 px vom Rand; keine durchgehenden Trennlinien mehr.
- **Palette:** eine Liste ohne Rahmen. Zeile 34 px, Radius 8, Marke + Name 13,5/500; Hover:
  Hover-Fläche. Kategorien in „overline“. Suche oben als Feld `sm`.
- **Eigenschaften:** oben ein Segment (Eigenschaften · Kommentare · Versionen, Wireframe 2.3);
  Titel mit Marke; Kennwerte (Ausgabeform, Parameter) als ruhige Zeile statt Kästen; dann die
  Einstellungen; „Wie es rechnet“ zugeklappt. Hinweise als Notiz.
- **Minimap:** erhöht, Haarlinie, Radius 14, Schatten 2; Knoten in der Kategorie-Farbe mit 55 %
  Deckkraft und Radius 3; Maske in „vertieft“ 70 %.
- **Zoom:** eine senkrechte Insel (Radius 12, Schatten 2), Knöpfe 32 px ohne Linien dazwischen
  (Touch: 36 px wie heute).
- „Wie die Daten fließen“: Insel unten in der Mitte.

### 6.6 Telefon

Bild `17`: links der heutige Editor mit dem Theme, daneben das Ziel aus dem Wireframe (Phase 4,
Schritt 12): senkrechtes Auto-Layout, Knoten in voller Breite mit der Form rechts im Kopf, Schrift
≥ 12 px, Aktionsleiste (+ Schicht · Eigenschaften · Trainieren).

---

## 7. Bewegung

Bilder: [`19-flow-der-weg.webp`](images/19-flow-der-weg.webp),
[`20-bewegung-uebergaenge.webp`](images/20-bewegung-uebergaenge.webp),
[`21-bewegung-mikro.webp`](images/21-bewegung-mikro.webp).

### 7.1 Regeln

1. Nur `transform` und `opacity` werden animiert. Schatten wechseln, indem eine zweite
   Schatten-Ebene per `opacity` einblendet (oder springen, bei 120 ms fällt es nicht auf).
2. Hinein mit `--bd-ease`, hinaus mit `--bd-ease-in` und 0,7 × Dauer, Bewegen mit
   `--bd-ease-inout`.
3. Richtung folgt dem Ablauf: vorwärts kommt von rechts, zurück von links. Panels kommen von der
   Seite, an der sie hängen. Menüs wachsen aus der Ecke ihres Auslösers.
4. Nichts federt, nichts läuft endlos außer Lade- und Fortschrittsring. Kein Konfetti.
5. Antwort auf eine Berührung in unter 100 ms sichtbar; keine Animation länger als 520 ms.

### 7.2 Übergänge

| Was | Bewegung | Dauer, Kurve | Umsetzung |
|---|---|---|---|
| Schritt wechseln | die helle Marke der Leiste gleitet zum neuen Schritt; alte Seite blendet aus (−12 px), neue ein (12 px → 0) | Marke 320 ms inout; Seite 140 ms hinaus, 200 ms herein | View Transitions (`<Link viewTransition>` von React Router, `view-transition-name` für Marke und Seite); ohne Unterstützung nur die Einblendung der neuen Seite |
| Drawer / Panel | translateX 24 px → 0 + opacity; Schleier blendet ein | 320 ms `--bd-ease`; zu: 220 ms `--bd-ease-in` | `Drawer`: `transitionProps={{ duration: 320, timingFunction: 'var(--bd-ease)' }}` im Theme, eigene Transition statt `slide-left` (voller Weg) |
| Dialog | scale 0.98 → 1 + opacity | 200 ms | `Modal` `transitionProps={{ transition: 'pop', duration: 200 }}` |
| Sheet (Telefon) | translateY 100 % → 0 | 320 ms | `Drawer position="bottom"` |
| Wizard weiter/zurück | Inhalt gleitet 16 px in Flussrichtung, Linie im Stepper füllt sich | 200 ms | CSS, `key` am Schritt |
| Menü, Popover, Tooltip | opacity + scale 0.98, Ursprung am Auslöser | 200 ms (Tooltip 120 ms) | `transitionProps={{ transition: 'pop-top-right', duration: 200 }}` |
| Toast | 8 px von unten + opacity; bleibt 4 s, Fehler bleiben | 200 ms | Notifications `transitionDuration` |
| Register wechseln | Strich gleitet zum neuen Eintrag, Inhalt blendet | 200 ms | ein absolut positionierter Strich mit `transform` |
| Aufklappen (Erweitert) | Inhalt blendet ein, Höhe springt | 200 ms | keine Höhen-Animation (Regel 1) |

### 7.3 Mikro-Interaktionen

| Was | Ruhe → Antwort | Dauer |
|---|---|---|
| Hauptaktion | Hover: −1 px, dunkler; Druck: scale 0.98; Fokus: Ring | 120 ms |
| Karte (anklickbar) | Hover: −2 px, Schatten 3, Rand Akzent-Linie | 200 ms |
| Zeile, Menüeintrag, Palette | Hover-Fläche | 120 ms |
| Schicht greifen | scale 1.03, rotate −1,2°, Schatten 4; die Zeile in der Palette bleibt getönt | 120 ms |
| Schicht ablegen | scale → 1, rotate → 0, Schatten → 2; der Knoten ist gewählt | 200 ms |
| Ziel beim Ziehen | Einfügemarke (3 px, Akzent 60 %) bzw. Hof am Zielknoten | sofort |
| Port | Hover 135 %; beim Verbinden passende Ports mit Hof, unpassende 40 % Deckkraft (Grund im Tooltip) | 120 ms |
| Verbindung entsteht | während des Ziehens gestrichelt in Akzent; danach zeichnet sich die Linie von der Quelle zum Ziel; die Form im Zielknoten blendet ein | 320 ms, 200 ms |
| Verbindung löschen | blendet aus | 140 ms |
| Trainingsfortschritt | der Bogen im Ring wächst je Epoche; neuer Punkt der Kurve blendet ein, Linie verlängert sich | 320 ms, 200 ms |
| Erfolg | Ring wird grün und schließt sich, der Haken zeichnet sich; in der Leiste erscheint „1 neu“; Toast | 520 ms |
| Kennzahl | zählt beim ersten Erscheinen von 0 auf den Wert | 520 ms |
| Laden | Skelette nach 150 ms, pulsieren über opacity; Inhalt gestaffelt (40 ms Abstand, 8 px, höchstens sechs Elemente) | 200 ms je Element |
| Datenfluss | Punkte (r 2,5 px, Akzent) wandern auf den Verbindungen des aktuellen Schritts; höchstens 12 Verbindungen gleichzeitig | 900 ms je Verbindung |

Die gezeichnete Linie und die wandernden Punkte sind die zwei Stellen, an denen SVG-Eigenschaften
animiert werden (`stroke-dashoffset`, `offset-distance`). Das ist die bewusste Ausnahme von
Regel 1: es sind dünne Pfade, höchstens zwölf, und sie pausieren, sobald die Fläche gezogen oder
gezoomt wird.

### 7.4 Weniger Bewegung

`prefers-reduced-motion: reduce` (die globale Regel in `global.css` und `respectReducedMotion`
bleiben): Seiten, Panels, Menüs erscheinen sofort; Hover und Druck wechseln nur die Farbe; die
gezogene Schicht folgt der Hand ohne Drehung; der Fortschrittsbogen springt je Epoche; der
Lade-Ring steht und daneben steht „Lädt …“; die Kennzahl steht sofort; statt wandernder Punkte
wird die Verbindung in Akzent gefärbt. Es geht keine Information verloren (Tabelle in Bild `21`).

### 7.5 Leistung

- Kein `backdrop-filter` auf Flächen mit mehr als 200 px Kante. Kopf, Leisten und Panels sind
  deckend (der klebende Kopf der Landing auch).
- `will-change` nur während einer Animation setzen, nicht dauerhaft.
- Schatten Stufe 3 und 4 nur an wenigen Elementen gleichzeitig (ein Menü, ein Dialog, die gezogene
  Schicht). Knoten haben Stufe 2; bei mehr als 150 Knoten im Bild fällt der Knoten-Schatten auf
  Stufe 1 (eine Klasse an der Fläche).
- Beim Ziehen und Zoomen der Fläche läuft keine andere Animation.
- Schriften mit `font-display: swap`, zwei davon vorab geladen (Abschnitt 10).

---

## 8. Dunkler Modus

Bild [`18-dunkel.webp`](images/18-dunkel.webp). Dieselben Rollen, andere Werte (3.1).

- **Tinte statt Grau:** Seite `#111119`, Fläche `#191923`, erhöht `#20202d`, vertieft `#0c0c13`.
  Tiefe entsteht aus Helligkeit: je näher am Betrachter, desto heller.
- **Keine satten Flächen** (Audit, „schwer“): Status sind Zeichen, Hinweise sind Notizen, Auswahl
  ist `#23223f` mit Akzent-Linie. Damit erledigt sich der größte Teil von Wireframe-Schritt 14.
- Akzent gefüllt `brick-5`, Links und Tertiär `#a9a4f7`, Fokusring `brick-3` (wie heute).
- Haarlinie `#313143`, Kontur `#3b3b4e`, Feldlinie `#77758f`.
- Diagramme: `--chart-surface` folgt der Fläche (`#191923` statt `#242424`). Die Diagrammfarben in
  `global.css` und `components/charts/colors.ts` sind gegen `#fff` und `#242424` geprüft; gegen
  die neue, etwas dunklere Fläche steigen die Kontraste der dunklen Reihe. `colors.test.ts` mit
  der neuen Fläche laufen lassen und die Konstanten dort anpassen.
- Landing: `prefers-color-scheme` wie heute; die Produktbilder bleiben hell (ein heller
  Screenshot auf dunkler Seite mit Haarlinie wirkt wie ein Foto). Dunkle Varianten der Bilder
  sind möglich (`<picture>` mit `media`), aber nicht nötig.

---

## 9. Barrierefreiheit

Was `docs/accessibility.md` beschreibt, bleibt und wird an drei Stellen besser.

**Kontrast (WCAG 2.2 AA), gerechnet:**

| Paar | Hell | Dunkel |
|---|---|---|
| Text auf Seite / Fläche / vertieft | 15,9 / 16,9 / 14,8 | 16,2 / 15,0 / 16,8 |
| Text 2 auf Seite / Fläche / vertieft | 9,0 / 9,5 / 8,4 | 11,3 / 10,5 / 11,7 |
| Gedämpft auf Seite / Fläche / vertieft / Hover | 5,6 / 5,9 / 5,2 / 5,3 | 7,3 / 6,8 / 7,6 / 5,7 |
| Gedämpft auf erhöht | – | 6,2 |
| Akzent-Text auf Seite / Fläche / Akzent hell | 8,9 / 9,5 / 8,2 | 8,4 / 7,8 / 6,8 |
| Weiß auf Akzent / Akzent Hover | 7,6 / 9,5 | 6,8 / 5,2 |
| Erfolg (`#237133` / `#5fcf95`) auf Fläche | 6,0 | 9,0 |
| Fehler (`#ad2424` / `#ff8e85`) auf Seite | 6,5 | 8,5 |
| `LIGHT_INK` auf Papier, kleinster Wert (gelb, lime) | 5,3 | – |
| `LIGHT_INK` auf vertieft, kleinster Wert (gelb) | 4,9 | – |
| Feldlinie gegen Fläche (Nicht-Text, ≥ 3) | 3,4 | 3,6 |
| Verbindung gegen Arbeitsfläche (≥ 3) | 3,1 | 3,9 |
| Fokusring gegen Seite / erhöht (≥ 3) | 7,2 | 5,5 / 4,8 |

Besser als heute:

1. **Felder** haben einen Rand mit 3:1 (heute 1,5:1). WCAG 1.4.11.
2. **Status ohne Farbe lesbar:** jedes Zeichen hat eine eigene Form (Haken, Bogen, Uhr,
   Ausrufezeichen, Quadrat) und steht immer neben einem Wort. WCAG 1.4.1.
3. **Platzhalter** in der gedämpften Farbe statt Mantines `gray-5` (2:1).

Unverändert Pflicht: Fokusring 2 px mit Abstand auf allem; Links im Text unterstrichen; Tippflächen
(28/34 px Symbol-Buttons auf Touch, 16 px Schrift in Feldern auf Touch); die Schritt-Leiste ist
eine `nav` mit ausgeschriebenem Zustand; Zeichen sind `aria-hidden`, der Zustand steht im Text;
Notizen mit Fehler-Zustand behalten `role="alert"`, alle anderen `role="status"` oder keine;
Reihenfolge im DOM = Reihenfolge am Bildschirm (schwebende Panels ändern sie nicht).

**Prüfen:** `scripts/axe-smoke.mjs` (im Prototyp: 38 Prüfungen auf Deutsch, hell und dunkel, ohne
schwere oder kritische Befunde), die axe-Tests in `src/a11y`, `colors.test.ts`. Jeder PR des Plans
nennt, was er davon laufen lässt.

---

## 10. Schriften und CSP

**Heute:** `theme.ts` und `landing.css` nennen `Inter` und `JetBrains Mono`, aber keine Datei wird
geladen (`landing.css`: „the fonts the system's own“). Wer Inter nicht installiert hat, sieht die
Systemschrift. Screenshots von einem Rechner mit Inter täuschen darüber hinweg.

**Ziel:** drei Dateien, selbst gehostet, keine fremden Server zur Laufzeit.

| Datei | Schrift | Umfang | Größe | Lizenz |
|---|---|---|---|---|
| `inter-var-latin.woff2` | Inter, variabel 100–900 | Latin (deckt Deutsch, „“ – … €) | 48 KB | SIL OFL 1.1 |
| `fraunces-display-500-latin.woff2` | Fraunces, fester Schnitt: Gewicht 500, optische Größe 96, SOFT 60, WONK 0 | Latin | 19 KB | SIL OFL 1.1 |
| `jetbrains-mono-var-latin.woff2` | JetBrains Mono, variabel 100–800 | Latin | 40 KB | SIL OFL 1.1 |

Quelle: die Pakete `@fontsource-variable/inter`, `@fontsource-variable/fraunces`,
`@fontsource-variable/jetbrains-mono` (nur zum Erzeugen; `fonts/fontbuild.py` schneidet Fraunces
mit `fonttools` auf den einen Schnitt zu und kopiert die beiden anderen). Die fertigen Dateien
liegen in `fonts/` und werden ins Repository eingecheckt; es kommt **keine** npm-Abhängigkeit dazu.
`NOTICE` um die drei Schriften und ihre Lizenz ergänzen.

**Einbau:**

- Ablage `frontend/src/fonts/`. Die App lädt sie über `@font-face` in `global.css` mit relativer
  URL; Vite legt sie mit Hash unter `/assets/` ab (dort gilt schon `Cache-Control: immutable`).
- Die Landing: `landing/plugin.ts` gibt die Schriftdateien wie die Bilder als Assets mit Hash aus
  und setzt die `@font-face`-Regeln mit diesen URLs vor das Stylesheet (heute geht `minifyCss` davon
  aus, dass `landing.css` keine `url()` enthält). In `layout.ts` zwei Zeilen
  `<link rel="preload" as="font" type="font/woff2" crossorigin href="…">` für Inter und Fraunces.
- `font-display: swap`. Damit beim Tausch nichts springt, bekommen die Ersatzschriften angepasste
  Metriken: `@font-face { font-family: 'Inter Fallback'; src: local('Arial'); size-adjust: 107%;
  ascent-override: 90%; descent-override: 22%; line-gap-override: 0%; }` und für Fraunces ein
  Ersatz auf `local('Georgia')` mit `size-adjust: 96%`. Die Werte am Bildschirm nachmessen.
- Die App muss JetBrains Mono nicht vorab laden; sie kommt mit dem ersten Knoten.

**CSP (`frontend/nginx.conf`):** Die Landing-Seiten haben
`default-src 'none'; … style-src 'self'; img-src 'self'; connect-src 'self'`. Es gibt kein
`font-src`, also greift `default-src 'none'`: **Schriften würden blockiert.** An den drei Stellen
(`location = /`, `location = /de/`, die Inhaltsseiten) `font-src 'self'` ergänzen und den Test in
`landing/landing.test.ts` anpassen (er vergleicht die Zeichenkette der CSP, Zeile 1137). Die
App-Seiten haben nur `frame-ancestors 'none'`, dort ist nichts zu tun.

Weitere Folgen der CSP für die Landing: `style-src 'self'` verbietet `style="…"`-Attribute und
`<style>`-Blöcke, also alles über Klassen in `landing.css`. Es gibt genau ein erlaubtes
Inline-Skript (Hash); neue Bewegung auf der Landing ist deshalb reines CSS (Abschnitt 11.5).

---

## 11. Landing

Die Landing ist die erste Berührung und am 13. Januar die Seite, die Show HN sieht. Sie bekommt
denselben Stil aus denselben Werten. Bilder:
[`12-ablauf-0-ankommen.webp`](images/12-ablauf-0-ankommen.webp) (Hero, Abschnitt, Preise),
[`22-landing-alle-seiten.webp`](images/22-landing-alle-seiten.webp) (alle Seitenarten, Telefon,
dunkel). Alles in diesen Bildern ist der Prototyp: die echten Seiten mit geänderter `landing.css`
und neu aufgenommenen Bildern.

### 11.1 Welche Seiten

Alle vorgerenderten Seiten nutzen dieselbe `landing.css`, denselben Kopf und Fuß (`layout.ts`).
Inhalt ist HTML ohne JavaScript; das bleibt so.

| Seite | Pfade | Quelle | Muster |
|---|---|---|---|
| Startseite | `/`, `/de/` | `render.ts`, `content/en.ts`, `de.ts` | Hero, Kurzfassung (`.glance`), Einsatzgebiete (`.rows`), Schritte (`.steps`), Funktionen (`.tiles`, `.grid`), Daten in Europa, Lehre (`.tinted`, `.checks`, `.discount`), Preise (Tabelle), FAQ |
| Beispiele, Übersicht | `/examples/`, `/de/beispiele/` | `pages.ts`, `content/examples.*` | Seitenkopf, Gruppen, Karten (`.cards`) |
| Beispiel (18 je Sprache) | `/examples/<slug>/` … | `pages.ts`, `examples/diagram.ts` | Seitenkopf mit zwei Buttons, Fakten-Leiste (`.facts-list`), Diagramm (SVG), Tabelle, Code (`pre.code`), verwandte Karten |
| Anleitungen, Übersicht | `/guides/`, `/de/anleitungen/` | `pages.ts`, `guideArt.ts` | Karten mit Zeichnung |
| Anleitung (6 je Sprache) | `/guides/<slug>/` … | `content/guides.*` | Lesetext (`.guide-text`, `.prose`), Inhaltsverzeichnis (`.toc`), nummerierte Schritte, Code, Bilder (`.frame`) |
| Agents | `/agents/`, `/de/agents/` | `content/agents.*` | Seitenkopf, Schritte, Code zum Kopieren (`pre.copy`) |
| Lehre, Über, Sicherheit, Datenschutz in der Lehre | `/teaching/`, `/about/`, `/security/`, `/teaching/data-protection/` und DE | `content/info.*` | Seitenkopf, Text, Definitionslisten, Tabellen |
| Preise (DE) | `/de/preise/` | `content/pricing.de.ts` | Tarif-Karten (`.plan-cards`), Vergleichstabelle, Hinweise |
| Angebote | `/pricing/offers/`, `/de/preise/angebote/` | `content/pricing.*` | Tabelle |
| Preise (EN), Rechtliches | `/pricing`, `/imprint`, `/privacy`, `/terms`, `/refund`, `/accessibility` | App-Seiten mit vorgerendertem Text (`appPages.ts`, `global.css` `.prerendered`) | App-Shell; ohne JavaScript die schlichte Fassung |
| 404 | alles andere | App (`NotFoundPage`) | App-Shell, `EmptyState` |

Für die App-Seiten mit vorgerendertem Text: die wenigen festen Werte in `global.css`
(`.prerendered`: `#dee2e6`, `#3d36db`, Radius 12) auf die neuen Werte setzen (`#e9e5dc`, Radius 16);
`PricingPage` und `LegalPage` kommen über Theme und Bausteine mit. Schritt 13 des Wireframes (Preise
aus einer Quelle) bleibt richtig und offen.

### 11.2 Kopf und Fuß

- **Kopf:** Papier, unten Haarlinie, klebt oben (`position: sticky`, deckend, kein Weichzeichner).
  Logo wie in der App; Links in Text 2, Hover mit Hover-Fläche (Radius 8), aktive Seite in
  Textfarbe 600; Sprachwahl als zwei kleine Flächen; rechts „Editor öffnen“ (Primär, klein).
  Telefon: die Links in einer zweiten Zeile wie heute.
- **Fuß:** vertiefte Fläche, vier Spalten wie heute; Links unterstrichen in Text 2.

### 11.3 Hero

Ab 68 rem zweispaltig (reines CSS-Grid auf `.hero .wrap`, das HTML bleibt):

- links (35 rem): h1 in „display-xl“, hier fest 3,25 rem, damit „Jede Form im Blick. / Der Code
  gehört Ihnen.“ auf zwei Zeilen fällt; Lead in Text 2 (17 px, höchstens 36 rem); zwei Buttons
  (Primär „Editor öffnen“, Sekundär „Preise“); die vier Fakten als ruhige Zeilen mit Ring-Haken in
  Erfolg statt getönter Pillen.
- rechts: das Produktbild, 54 rem breit, ragt über den rechten Rand hinaus (die Sektion schneidet
  es ab), Radius 16, Haarlinie, Schatten 4; darunter die Bildunterschrift in gedämpft.

Unter 68 rem einspaltig wie heute, das Bild nach den Fakten. Das Produkt ist damit im ersten
Bildschirm (heute beginnt es bei 670 von 900 px).

Zum Text (entschieden, Abschnitt 15): den Lead auf zwei Sätze kürzen. Sieben
Zeilen vor dem ersten Button sind auch in der schmalen Spalte viel; der Rest steht zwei Abschnitte
weiter in „Das Wichtigste in Kürze“.

### 11.4 Abschnitts-Muster

| Muster | Klasse | Neu |
|---|---|---|
| Abschnitt | `main > section` | keine Trennlinie mehr; Abstand 4,5 rem (Telefon) / 6,5 rem; die Abschnitte wechseln zwischen Papier und Weiß, „Lehre“ auf vertieft |
| Abschnitts-Titel | `h2` | „display-l“; Einleitung in Text 2, höchstens 44 rem |
| Kurzfassung | `.glance` | Definitionsliste mit Haarlinien (bleibt), Begriffe 600 |
| Text + Bild im Wechsel | `.rows`, `.frame` | Bild Radius 14, Haarlinie, Schatten 3; h3 20 px |
| Schritte | `.steps` | die Ziffer in der Display-Schrift (2,5 rem, Akzent-Text), darunter h3 und Text, Bild im Verhältnis 8:5 |
| Funktions-Kacheln | `.tiles`, `.grid` | Bild oben (Radius 14), h3, Text; ohne Kasten, das Raster trägt |
| Häkchen-Liste | `.checks` | kleine Brick-Marke (0,55 × 0,35 rem, Radius 2) statt Quadrat |
| Hervorhebung | `.discount` | als Notiz: Linie oben (Kontur) und unten (Haarlinie), keine Fläche, kein Farbbalken |
| Tarif-Karten | `.plan-card` | weiß, Radius 16, Schatten 1; empfohlen: Auswahlring in Akzent, „Empfohlen“ als Text in Akzent-Text; Preis in der Display-Schrift (2,5 rem) |
| Tabelle | `.table`, `table` | in einer weißen Karte (Radius 16, Schatten 1), nur waagerechte Haarlinien, Kopf in „meta“ |
| FAQ | `.faq` | zweispaltig wie heute, Frage 600, Antwort Text 2 |
| Karten (Beispiele, Anleitungen, Verwandtes) | `.cards li` | weiß, Radius 16, Schatten 1; Hover hebt 2 px (Schatten 3) |
| Fakten-Leiste | `.facts-list` | vertiefte Fläche, Radius 14, Label in „meta“, Wert 600 |
| Diagramm | `.diagram`, `examples/diagram.ts` | Fläche vertieft, Radius 16. **Das SVG neu zeichnen wie die Knoten der App:** Karte Radius 8, Brick-Marke statt Farbkante, Form in Mono, Verbindungen 1,5 px mit runden Ecken |
| Code | `pre.code`, `pre.snippet`, `pre.copy`, `.hljs-*` | weiße Karte, Radius 14, Haarlinie, Schatten 1, JetBrains Mono 13/1.6; die Farben der Hervorhebung bleiben (schon geprüft) |
| Lesetext | `.guide-text .prose` | 17 px / 1.7, Spalte 41 rem; h2 im Text „display“ 1,4–1,6 rem; nummerierte Schritte mit Ziffer im Ring |
| Inhaltsverzeichnis | `.toc` | Titel in „overline“ (Inter, nicht Display), Links in Text 2, links eine Haarlinie |
| Brotkrumen, Kicker | `.crumbs`, `.kicker` | 14 px; Kicker in Akzent-Text 600 |
| Aufforderung am Ende | Button-Zeile am Seitenende | Primär „Im Editor öffnen“; kein eigenes farbiges Band |
| Zeichnungen der Anleitungen | `guideArt.ts` | Farben aus den Rollen (Kontur, Akzent, Kategorie-Farben), Strich 1,5 px |

### 11.5 Bewegung auf der Landing

Nur CSS: Buttons heben und drücken sich wie in der App, Karten heben sich. Optional, als
Verbesserung ohne Risiko: Abschnitte blenden beim Scrollen ein
(`animation-timeline: view()` in `@supports`, 12 px, 320 ms); wo der Browser das nicht kann, steht
alles einfach da. Unter `prefers-reduced-motion` nichts davon.

### 11.6 Bilder

- **Alle Screenshots neu aufnehmen**, sobald die App ihr neues Aussehen hat:
  `node landing/screenshots/shoot.mjs` und `--lang de` (15 Motive × 2 Sprachen × 2–3 Breiten).
  `shots.mjs` findet Elemente über Texte und Rollen; nach dem Umbau der Werkzeugleiste und der
  Tabs die Selektoren und die festen Ausschnitte prüfen. Der Prototyp hat neun deutsche Motive
  schon neu aufgenommen (so entstanden die Bilder `12` und `22`); die Dateien lagen geändert im
  Prototyp unter `frontend/landing/images/*.de-*.webp`.
- **Marken-Bilder** aus `scripts/brand-images.mjs` (Open-Graph-Bild, Link-Vorschau, Social
  Preview): Papier statt Weiß, Fraunces für die Überschrift, Knoten im neuen Stil, Farben aus den
  Rollen. Wichtig für den 13. Januar: das ist das Bild, das in geteilten Links erscheint.
- Favicon und Logo bleiben.

---

## 12. Wireframe-Abgleich

Jedes Element des Wireframes, wo es im neuen Entwurf steht und ob sich etwas geändert hat.
„Echt“ = echte App mit Prototyp, „Mockup“ = HTML-Entwurf.

| Wireframe | Im neuen Entwurf | Bild | Geändert? |
|---|---|---|---|
| **1.1** Kopf Desktop: Logo, Netz-Umschalter, Schritt-Leiste, Hilfe, Konto | Kopf 56 px wie beschrieben; Schritt-Leiste als eingelassene Spur mit Ring-Zeichen | `13` (echt), `14`–`16` (Mockup), `19` | Aussehen neu, Aufbau gleich. Status-Punkt wird Ring-Zeichen |
| 1.1 Status je Schritt (✓, ●, ◌, Anzahl) | offen, hier, erledigt, läuft, blockiert, Anzahl / „1 neu“ | `19` | um „blockiert + hier“ und „1 neu“ ergänzt |
| **1.2** Kopf Telefon, Aktionsleiste, untere Navigation | Kopf mit Logo-Zeichen, Umschalter, Konto; schwebende Aktionsleiste; vier Schritte unten | `17`, `19` | Aktionsleiste schwebt (Radius 16, Schatten) statt randbündig |
| **1.3** Konto-Menü | Name · Tarif, dünner Meter, Einstellungen, API & Agenten „2 warten“, Aktivität, Sprache, Design, Abmelden | `10` (Menü) | Zähler als Text statt Badge |
| **1.4** Routen (`/networks`, `/runs/:id`, `/settings/*`) | unverändert übernommen | Plan | nein |
| **2** fünf Vorlagen mit Breiten | `PageShell` mit denselben Breiten | `10` (Seitengerüst) | nein |
| **2.1** Listenseite: Kopf, Tabs + Werkzeuge, Karten, Leerzustand | `PageHeader`, Register + Suche + Sortierung, Netz-Karte mit Vorschau und bestem Training, gestrichelte Beispiel-Kachel | `16` (Mockup), `17` | Tabs als Register; Karte mit Vorschau wie im Wireframe vorgesehen |
| **2.2** Detailseite Ergebnis: Brotkrume, Titel, eine Kennzahl, ActionBar, Tabs, 2/3 + 1/3 | genau so; Kennzahl 72 px (Inter 600, Name der Metrik darunter) ohne Kasten, Nebenwerte als Zeile | `15`, `18`, `17` | Kennzahl ohne Kasten; Tabs als Register |
| **2.3** Editor: Palette, eine Zeile Werkzeugleiste (Status links, ein Primär rechts), Panel-Tabs, Reihenfolge im Panel | schwebende Leiste und Panels; Panel-Tabs als Segment | `13` (echt), `14` (Mockup zeigt Ziel-Leiste) | Panels schweben statt mit Trennlinie; Panel-Tabs sind ein Segment |
| 2.3 Telefon: senkrechtes Layout, Aktionsleiste | wie Wireframe | `17` (Mockup) | nein |
| **2.4** Wizard: 3 Schritte, Auswahl-Karten, Prüfergebnis inline, fester Fuß mit Kosten | wie Wireframe; Prüfergebnis als Notiz; „Direkt starten“ als Tertiär | `14`, `17` | nein (nur Aussehen) |
| **2.5** Einstellungen: Seitennavigation 220 px, Abschnitte, 1 Primär je Abschnitt | wie Wireframe; Navigation gruppiert („Konto“, „Agenten“) | `16`, `18`, `17` | Gruppen-Überschriften ergänzt |
| **3** Hauptablauf, eine Hauptaktion je Ansicht, Verhalten bei Blockade | unverändert; als Tabelle und in sieben Zuständen der Leiste gezeigt | `19` | nein |
| **4.1** Buttons: Primär, Sekundär, Tertiär, destruktiv, Größen, kein Lila | übernommen; Aussehen in 4.1 | `10`, `11` | Höhen bleiben Mantine (36/42) |
| **4.2** Seite / Panel / Drawer / Modal / Sheet / Menü | übernommen; Aussehen in 4.10 | `10`, `14`, `15`, `20` | nein |
| **4.3** Leer, Laden, Fehler | `EmptyState` mit Strichzeichnung statt Symbol 40 px; Skelette; Fehler als Notiz | `10`, `21` | Symbol → Strichzeichnung; `Alert` → Notiz |
| **4.4** Benachrichtigungen | Toast als „Blatt“; Regeln gleich | `10`, `20` | nur Aussehen |
| **4.5** Tabelle oder Karten | übernommen | `10`, `16` | nein |
| **4.6** Formulare | übernommen; Feldlinie 3:1 | `10`, `14` | Feldrand kräftiger |
| **4.7** Status-Badges (Pille, feste Farben) | Ring-Zeichen + Wort | `11b`, `10` | **ja**, siehe 13 |
| **5.1** Abstände | übernommen, dazu `--app-float`, `--app-header-gap` | `09` | ergänzt |
| **5.2** Schrift | Rollen erweitert um die Display-Schrift | `09` | **ja**, siehe 13 |
| **5.3** Farben und Rollen | Rollen bleiben, Werte neu („Stein“, „Tinte“) | `09` | **ja**, Werte |
| **5.4** Radius 4/8/16/32 | 6/8/10/16/24 | `09` | **ja** |
| **5.5** Schatten (flach mit Rand, xs, md, xl) | fünf Stufen, Karten mit Schatten 1 | `09` | **ja** |
| **5.6** Theme-Ergänzungen | 3.9 | – | Badge-Standard anders |
| **6** Glossar und Stilregeln | unverändert; alle Mockups nutzen es (Netz, Training/Trainings, Ergebnisse, Mitgelieferte Datensätze, Zufallsdaten, „Sie“) | alle | nein |
| **7** Phase 2 (Schritte 5–7) | Plan, Schritte 6–8, direkt im neuen Stil | `16` | eingeordnet |
| 7 Phase 3 (Schritte 8–10) | Plan, Schritte 9, 10, 13 | `14`, `15`, `19` | eingeordnet |
| 7 Phase 4 (Schritte 11–14) | Plan, Schritte 14–17; Schritt 14 „Dunkler Modus“ ist mit Schritt 1 weitgehend erledigt | `18` | eingeordnet |

---

## 13. Bewusste Abweichungen vom Wireframe

Diese Punkte müssen im jeweiligen PR in `wireframe.md` nachgezogen werden (Regel aus `CLAUDE.md`).

1. **4.7 Status-Badges → Ring-Zeichen und Wort.** Grund: deine Rückmeldung zu Checkpoint 2
   („weniger KI-generiert, edler“). Pillen mit Tönung sind der Baukasten-Look; ein Zeichen mit
   eigener Form ist ruhiger und auch ohne Farbe lesbar. „Läuft“ wird Akzent statt Blau, „Wartet“
   gedämpft statt Gelb. `Badge`-Standard wird die Umriss-Marke (`variant="outline"`, Radius 6)
   statt `light` + Pille.
2. **Tabs → Register** (Linie oben, Tintenstrich) und **Panel-Tabs → Segment.** Grund wie 1.
3. **`Alert` → Notiz** (Haarlinien, Leitwort in der Serife, keine Fläche). Ersetzt den Vorschlag
   aus 5.3 (dezente Tönung + 3-px-Rand), den du in Checkpoint 2 gesehen und verworfen hast.
4. **5.4 Radius:** `md` 10 statt 8, `xl` 24 statt 32, `xs` 6. Grund: „weichere Kanten“; 32 wäre
   für Dialoge zu rund, Pillen bekommen 999.
5. **5.5 Schatten:** Karten haben Schatten 1 zusätzlich zur Haarlinie (Wireframe: flach mit Rand).
   Grund: auf Papier trennt der Schatten weiße Flächen weicher als eine kräftigere Linie.
6. **5.2 Schrift:** Seitentitel 30 px in der Display-Schrift statt 26 px Inter; Hauptkennzahl 48
   (Ergebnisseite 72) statt 32. Grund: die Serife braucht Größe, und die Kennzahl ist der Moment,
   auf den der ganze Ablauf zuläuft. Die Kennzahl steht seit Entscheidung 15.8 in Inter 600, die
   Größen bleiben.
7. **2.3 Editor:** Panels und Werkzeugleiste schweben über der Fläche (10 px Abstand, Radius 16)
   statt randbündig mit Trennlinien. Breiten und Verhalten bleiben. Kostet rund 20 px Arbeitsfläche
   je Seite; dafür verschwinden drei durchgehende Linien.
8. **4.3 Leerzustand:** Strichzeichnung statt Symbol in getönter Kachel.
9. **Ergänzt, nicht geändert:** Zustand „blockiert und hier“ in der Schritt-Leiste, „1 neu“ an
   „Ergebnisse“, Gruppen in der Einstellungs-Navigation, die Vorhersage als Panel der
   Ergebnisseite.

---

## 14. Abhängigkeiten

- **Laufzeit:** keine neue. Die Schriften sind Dateien im Repository (107 KB).
- **Entwicklung:** keine neue npm-Abhängigkeit. `fontbuild.py` braucht einmalig Python mit
  `fonttools` und `brotli` und die drei fontsource-Pakete; nur nötig, wenn die Schriften neu
  erzeugt werden.
- **Browser-Funktionen mit Rückfall:** View Transitions (ohne: Einblendung), `animation-timeline`
  (ohne: statisch). `color-mix()` nutzt die App heute schon (Knotenkopf); das Konzept braucht es
  für Höfe und Mischflächen. Weil `vite.config.mjs` als Untergrenze Chrome 105 und Safari 15.4
  nennt und `color-mix` erst ab Chrome 111 / Safari 16.2 gilt, jeweils eine feste Farbe als
  Rückfall davor setzen.

---

## 15. Entscheidungen

Alexander hat am 10. Dezember 2026 alle Vorschläge dieses Abschnitts angenommen. Die Fragen
bleiben stehen, damit der Grund nachvollziehbar ist; die Entscheidung steht jeweils dahinter.

1. **Serife in der App: wie weit?** Vorschlag: Seitentitel, Dialog- und Leerzustand-Titel,
   Hauptkennzahl, Leitwort der Notiz. Wenn dir das in der App zu viel ist: nur Seitentitel und
   Kennzahl. Ein Token, kein Umbau.
   **Entschieden:** wie vorgeschlagen, die Serife trägt Seitentitel, Dialog- und
   Leerzustand-Titel, die Hauptkennzahl und das Leitwort der Notiz. Für die Kennzahl geändert
   durch 8.
2. **Lead im Hero der Landing kürzen?** Ich empfehle zwei Sätze (11.3). Der lange Text hat
   vermutlich einen Zweck für Suchmaschinen; er bliebe zwei Abschnitte tiefer erhalten.
   **Entschieden:** auf zwei Sätze kürzen (Plan, Schritt 4); der lange Text bleibt in
   „Das Wichtigste in Kürze“.
3. **Umfang vor dem 13. Januar** (Abschnitt 16): Mein Vorschlag nimmt Fundament, Landing,
   Arbeitsfläche, Bausteine, Phase 2 und die Schritt-Leiste mit Ergebnisseite vor den Launch; der
   Wizard, der Telefon-Editor und die feine Bewegung kommen danach. Wenn die Zeit knapp wird, ist
   die Reihenfolge so gebaut, dass man nach jedem Schritt aufhören kann.
   **Entschieden:** die Schritte 0 bis 12 vor dem Launch, 13 bis 17 danach.
4. **Feldlinie 3:1.** Sie ist sichtbar kräftiger als heute. Ich halte sie für richtig
   (Barrierefreiheit, und sie macht Formulare präziser). Wenn sie dir zu hart ist: `#a8a294`
   (2,5:1) ist die weichere Wahl, erfüllt 1.4.11 aber nicht.
   **Entschieden:** 3:1 (`#8f8a80` hell, `#77758f` dunkel).
5. **Landing-Screenshots im Dunkeln:** hell lassen (Vorschlag) oder dunkle Varianten aufnehmen
   (doppelte Bildmenge).
   **Entschieden:** hell lassen, keine dunklen Varianten.
6. **Telefon-Kopf für Gäste:** nur „Registrieren“ (Wireframe) oder zusätzlich Sprache; ich folge
   dem Wireframe.
   **Entschieden:** nur „Registrieren“.
7. **Wo steht „Preise“ in der App?** Heute als Link im Kopf (drei Tests prüfen das). Das Wireframe
   hat ihn dort nicht mehr; Angemeldete finden „Tarife vergleichen“ im Konto-Menü. Für Gäste
   schlage ich einen Eintrag „Preise“ im Hilfe-Menü vor und den Link im Fuß der Anmelde- und
   Registrier-Seite.
   **Entschieden:** wie vorgeschlagen. Wenn der Link im Kopf entfällt (Plan, Schritt 9), finden
   Angemeldete „Tarife vergleichen“ im Konto-Menü und Gäste „Preise“ im Hilfe-Menü und im Fuß
   der Anmelde- und Registrier-Seite.
8. **Ergebniszahlen in der Serife?** Nach den ersten Ergebnisseiten (Plan, Schritte 7 und 10)
   schrieb Alexander am 10. Dezember 2026: „Das Ergebnis der Läufe sollte in einer anderen
   Schriftart sein, weniger geschwungen, und unter dem Ergebnis sollte noch die Metrik dabei
   stehen.“
   **Entschieden:** Ergebniszahlen stehen nicht in Fraunces, sondern in Inter 600 mit
   Tabellenziffern (große mit leicht negativer Laufweite); Größen und Rangfolge bleiben (72 px
   auf der Ergebnisseite, 22 px auf der Netz-Karte). Unter jeder Ergebniszahl steht der Name
   ihrer Metrik, klein und gedämpft, aus derselben Kennzahl, die die Zahl gewählt hat
   („Testgenauigkeit“, „Mittlere IoU (Test)“, „R² (Validierung)“, „Validierungsverlust“;
   `experiments/headline.ts`). Wo es eng ist (Listenzeilen), steht er kurz darunter oder
   daneben, aber immer. Fraunces bleibt für Überschriften, Seiten- und Dialog-Titel, Titel der
   Leerzustände und das Leitwort der Notiz. Die Preise der Landing und der Tarifseite bleiben in
   Fraunces: sie sind kein Ergebnis eines Trainings, und dort trägt die Serife die Überschriften
   ringsum.

---

## 16. Umsetzungsplan (Kurzfassung)

Ausführlich in `implementation-plan.md`: je Schritt Ziel, Dateien, Vorgehen, Akzeptanzkriterien,
Bilder. **Vor** = vor dem Launch am 13. Januar 2027.

| # | PR | Wirkung | Größe | Wann |
|---|---|---|---|---|
| 0 | Konzept ins Repository (`docs/design/`) | Grundlage | S | Vor |
| 1 | Fundament: Schriften, Theme, Rollen, CSP | die ganze App wechselt Farbe, Schrift, Rundung, Tiefe | M | Vor |
| 2 | Arbeitsfläche: Knoten, Verbindungen, schwebende Panels und Leiste | der meistgesehene Bildschirm | M | Vor |
| 3 | Typografische Bausteine: Status, Register, Notiz, Marke, Toast | „edel“ in jeder Ansicht | M | Vor |
| 4 | Landing: Werte, Hero, Abschnitts-Muster, alle Seitenarten, Diagramm | erster Eindruck | M | Vor |
| 5 | Bewegung, Grundlagen: Tokens, Buttons, Karten, Drawer/Dialog/Menü | „Flow“ im Kleinen | S | Vor |
| 6 | Layout-Bausteine (Wireframe 5) | Gerüst für alles Weitere | M | Vor |
| 7 | Listen auf die Vorlage (Wireframe 6) | Meine Netze, Trainings, Aktivität | M | Vor |
| 8 | Einstellungen (Wireframe 7) | `/settings`, Weg zum Bezahlen | M | Vor |
| 9 | Schritt-Leiste und Kopf (Wireframe 9) | der Weg wird sichtbar | M | Vor |
| 10 | Ergebnisseite (Wireframe 8) | das Ergebnis bekommt seinen Ort | M–L | Vor |
| 11 | Landing-Screenshots und Marken-Bilder neu (EN + DE) | Landing zeigt die neue App | S | Vor, zuletzt |
| 12 | Feinschliff vor dem Launch: Durchsicht aller Seiten hell/dunkel/Telefon, axe, Lighthouse | Sicherheit | S | Vor |
| 13 | Training als Wizard (Wireframe 10) | Einrichten in drei Schritten | M–L | Nach |
| 14 | Bewegung, Ablauf: Schritt-Wechsel, Fortschritt, Erfolg, Laden | „Flow“ im Großen | M | Nach |
| 15 | Fläche in Bewegung: Ziehen, Verbinden, Datenfluss | Editor fühlt sich lebendig an | M | Nach |
| 16 | Telefon-Editor (Wireframe 12) | Editor auf 390 px nutzbar | M–L | Nach |
| 17 | Preise aus einer Quelle (Wireframe 13), Wording-Rest (11) | Einheit | M | Nach |

Die Schritte 1 bis 5 ändern nur das Aussehen und können unabhängig von den Struktur-Schritten 6
bis 10 geprüft werden. Wird die Zeit knapp, ist nach Schritt 5 plus Schritt 11 ein
launchfähiger Stand erreicht: die heutige Struktur im neuen Stil.

---

## Anhang A · Bilder

| Datei | Inhalt | Checkpoint |
|---|---|---|
| [`01-ist-landing.webp`](images/01-ist-landing.webp) … [`06-ist-telefon.webp`](images/06-ist-telefon.webp) | heutige Oberfläche mit nummerierten Befunden | 1 |
| [`07-richtung-A-atelier.webp`](images/07-richtung-A-atelier.webp), [`08-richtung-B-strom.webp`](images/08-richtung-B-strom.webp) | die zwei Richtungen als Style-Tiles (B verworfen) | 1 |
| [`09-grundlagen-tokens.webp`](images/09-grundlagen-tokens.webp) | Farbrollen, Schrift, Abstände, Radius, Tiefe, Linien, Bewegung | 2 |
| [`10-bausteine-hell.webp`](images/10-bausteine-hell.webp), [`11-bausteine-dunkel.webp`](images/11-bausteine-dunkel.webp) | Bausteine, überarbeitete Fassung | 2 |
| [`11b-tabs-badges-hinweise.webp`](images/11b-tabs-badges-hinweise.webp) | Tabs, Badges, Hinweise: vorher und neu, hell und dunkel | 2b |
| [`12-ablauf-0-ankommen.webp`](images/12-ablauf-0-ankommen.webp) | Landing-Hero, Abschnitt, Preise, Registrieren | 3 |
| [`13-ablauf-1-2-daten-netz.webp`](images/13-ablauf-1-2-daten-netz.webp) | ① Daten, ② Netz (echte App) | 3 |
| [`14-ablauf-3-training.webp`](images/14-ablauf-3-training.webp) | ③ Wizard in drei Schritten, Training läuft | 3 |
| [`15-ablauf-4-5-ergebnisse-nutzen.webp`](images/15-ablauf-4-5-ergebnisse-nutzen.webp) | ④ Ergebnisseite, ⑤ Vorhersagen | 3 |
| [`16-listen-einstellungen.webp`](images/16-listen-einstellungen.webp) | Meine Netze, Einstellungen; darunter heutige Seiten nur mit Theme | 3 |
| [`17-telefon.webp`](images/17-telefon.webp) | zwölf Telefon-Screens | 3 |
| [`18-dunkel.webp`](images/18-dunkel.webp) | Editor, Ergebnis, Landing, Einstellungen dunkel | 3 |
| [`19-flow-der-weg.webp`](images/19-flow-der-weg.webp) | Schritt-Leiste in sieben Zuständen, eine Hauptaktion je Ansicht | 4 |
| [`20-bewegung-uebergaenge.webp`](images/20-bewegung-uebergaenge.webp) | Übergänge als Bildfolgen | 4 |
| [`21-bewegung-mikro.webp`](images/21-bewegung-mikro.webp) | Mikro-Interaktionen, weniger Bewegung, Leistung | 4 |
| [`22-landing-alle-seiten.webp`](images/22-landing-alle-seiten.webp) | alle Arten von Landing-Seiten im neuen Stil | 5 |

## Anhang B · Prototyp

Der Prototyp lag **nicht eingecheckt** in einem eigenen Arbeitsverzeichnis (Stand `origin/main`
`fa8e29f` plus Änderungen); eine Kopie ist das Arbeitsmaterial `prototype/` (Einleitung):

- `prototype/prototype.patch`: `git diff` von `frontend/src` und `frontend/landing/landing.css`
  (11 Dateien). Anwenden mit `git apply` auf `fa8e29f`.
- `prototype/new-files/`: `src/atelier.css` (alle globalen Regeln des neuen Aussehens in einem
  Block), `src/components/StepBarProto.tsx` und `.module.css` (Schritt-Leiste und untere Navigation
  mit festen Zuständen, nur zum Zeigen).
- `fonts/`: die drei Schriftdateien; der Prototyp erwartet sie unter `frontend/public/fonts/`.
- Neun deutsche Landing-Bilder waren dort überschrieben
  (`frontend/landing/images/*.de-*.webp`), nicht in der Kopie.

Wiederverwendbar sind: `theme.ts` (fast Zielform), die Regeln in `atelier.css` (auf `global.css`
und Module verteilen), `LayerNode.module.css`, `Palette.module.css`, `flow.ts`, der Block am Ende
von `landing.css`. **Nicht** übernehmen: die CSS-Tricks, die `Badge` und `Alert` über
Attribut-Selektoren und `!important` umbiegen (sie zeigen nur das Ziel; richtig sind `StatusLabel`
und `classNames`), die Schritt-Leiste mit festen Zuständen, das Ausblenden des Netznamens per CSS.

## Anhang C · Was gemessen wurde

- Kontraste: Abschnitt 9, gerechnet nach WCAG 2.x aus den Hex-Werten.
- `scripts/axe-smoke.mjs` gegen den Prototyp (Deutsch, hell und dunkel; Editor, Daten,
  Training-Panel, Ergebnis, Listen, Konto, Tokens, Aktivität, Anmelden, Registrieren, Preise,
  Rechtliches, 404): 38 Prüfungen, 0 mit schweren oder kritischen Befunden.
- `tsc --noEmit` im Prototyp: ohne Fehler.
- `npx vitest run` im Prototyp: 1961 Tests bestanden, 53 übersprungen, **5 fehlgeschlagen**, alle
  erwartbar und alle wegen des Kopfes bzw. der Werkzeugleiste, keiner wegen Theme, Farben oder
  Landing: `a11y/pages.test.tsx` (sucht die Navigation „Main“), `components/AppHeader.test.tsx`,
  `billing/AccountBilling.test.tsx`, `billing/PricingPage.test.tsx` (suchen den Link „Pricing“ im
  Kopf) und `builder/Toolbar.test.tsx` (erwartet `variant="default"` an den Nebenaktionen).
  `landing.test.ts` und `charts/colors.test.ts` laufen mit den neuen Werten durch.
- Schriftgrößen: Dateigrößen der woff2-Dateien wie in Abschnitt 10.
