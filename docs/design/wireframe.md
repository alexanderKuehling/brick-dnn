# Brick DNN: vereinheitlichtes Wireframe und Muster

Zielbild für die App (`frontend/src`), abgestimmt mit der Landing (`frontend/landing`). Es ist
bewusst nah am heutigen Stand: gleiche Technik (Mantine 9, React Router), gleiche Farben, vieles
wird nur umgehängt statt neu gebaut. Die Befunde dazu stehen in [`ux-audit-2026-12.md`](ux-audit-2026-12.md). Eine Ansicht der
Wireframes zum Durchblättern (hell/dunkel, Desktop und Telefon nebeneinander) ist
[`wireframe.html`](wireframe.html).

**Leitidee:** Ein sichtbarer Weg, **Daten → Netz → Training → Ergebnisse → Nutzen
(Vorhersagen/Export)**, und auf jeder Ansicht genau **eine** Hauptaktion, die zum nächsten
Schritt führt.

---

## 1. App-Shell

### 1.1 Desktop (ab `sm`, 768 px)

```
┌────────────────────────────────────────────────────────────────────────────────┐
│ ▣ Brick DNN │ Small CNN (MNIST) ▾ │ ① Daten ─ ② Netz ─ ③ Training ─ ④ Ergebnisse │ ? │ (A)▾ │
└────────────────────────────────────────────────────────────────────────────────┘
   Logo → /app   Netz-Umschalter       Schritt-Leiste (Tabs mit Status)            Hilfe Konto
```

- **Logo**: zur Startansicht der App (zuletzt offenes Netz). Kein Link zurück zur Landing im
  Kopf, dafür steht „brickdnn.com“ im Hilfe-Menü.
- **Netz-Umschalter** (der „Arbeitsbereich“): Name des offenen Netzes mit ▾. Enthält: Zuletzt
  geöffnet (5) · Alle Netze … (`/networks`) · Neues Netz · Aus Beispiel beginnen … · Netz
  importieren (JSON). Ersetzt „My networks“ im Kopf und die Netz-Teile des Datei-Menüs.
- **Schritt-Leiste**: vier Tabs, die zum offenen Netz gehören. Jeder Tab hat einen Status-Punkt:
  - ① **Daten** (`/data`): ✓ sobald dem Netz ein Datensatz zugeordnet ist (oder ein mitgelieferter
    passt), sonst leer.
  - ② **Netz** (`/app`): ✓ gültig, ● Probleme (rot, mit Anzahl).
  - ③ **Training** (`/app?panel=train` bzw. Drawer): ◌ läuft (mit „Epoche 4/30“), ✓ mindestens ein
    fertiges Training.
  - ④ **Ergebnisse** (`/runs`, Detail `/runs/:id`): Anzahl der Trainings dieses Netzes.
  Die Leiste erklärt sich selbst, eine Tour braucht es dafür nicht.
- **? Hilfe**: Tour starten · Erste Schritte (Checkliste) · Anleitungen ↗ · Beispiele ↗ ·
  Tastenkürzel · Kontakt · Rechtliches (Impressum, Datenschutz, AGB, Barrierefreiheit) · Quellcode
  auf GitHub ↗.
- **Konto (A)▾** (siehe 1.3).
- Gäste sehen statt (A)▾: `Anmelden` (Sekundär) und `Kostenlos registrieren` (Primär).

### 1.2 Telefon (unter `sm`)

```
┌──────────────────────────────┐
│ ▣  Small CNN (MNIST) ▾   (A) │  56 px: Logo-Zeichen, Netz-Umschalter, Konto
├──────────────────────────────┤
│                              │
│        Inhalt der            │
│        Ansicht               │
│                              │
├──────────────────────────────┤
│ [   ▷ Trainieren          ]  │  Aktionsleiste der Ansicht (nur die Hauptaktion + ⋯)
├──────────────────────────────┤
│ ⬚ Daten  ⬡ Netz  ▷ Training  ▤ Ergebn. │  untere Navigation, 4 Schritte mit Status-Punkt
└──────────────────────────────┘
```

- Kein ☰-Menü mehr: Seiten sind die vier Schritte unten, alles andere steckt im Konto-Menü.
- Gäste: oben rechts `Registrieren` statt (A).
- Sprache und Design liegen im Konto-Menü (Gäste: im Hilfe-Abschnitt des Menüs ⋯).

### 1.3 Konto-Menü

```
┌──────────────────────────────┐
│ ada · Free-Tarif             │
│ ▓▓▓░░░░░░░ 10 von 60 CPU-Min.│  Verbrauch, Klick → Einstellungen › Tarif
│ [Tarife vergleichen]         │  nur ab 80 % oder im Free-Tarif
├──────────────────────────────┤
│ Einstellungen                │  /settings
│ API & Agenten          2 ●   │  /settings/agents (wartende Freigaben als Badge)
│ Agenten-Aktivität  vor 5 Min.│  /settings/activity
├──────────────────────────────┤
│ Sprache    [EN | DE]         │
│ Design     [Hell|Dunkel|Auto]│
├──────────────────────────────┤
│ Abmelden                     │
└──────────────────────────────┘
```

Alle Einträge sind echte Links (`component={Link}`), damit sie sich in einem neuen Tab öffnen
lassen.

### 1.4 Routen

| Heute | Ziel | Bemerkung |
|---|---|---|
| `/app` | `/app` | Editor (Schritt ②). Training bleibt als Panel hier. |
| `/data/:prepId?` | `/data/:prepId?` | Schritt ①, unverändert. |
| `/projects` | `/networks` | Liste „Meine Netze“, Redirect von `/projects`. |
| `/runs` | `/runs` | Schritt ④ als Liste, mit Filter `?network=`. |
| – | `/runs/:id` | **neu**: Ergebnisseite eines Trainings (heute nur im Drawer). |
| `/account`, `/tokens`, `/activity` | `/settings`, `/settings/agents`, `/settings/activity` | eine Einstellungsseite mit Abschnitts-Navigation, Redirects behalten. |
| `/pricing` (EN, App) + `/de/preise/` (Landing) | eine Quelle | siehe Migrationsplan Schritt 9. |

---

## 2. Seitenvorlagen

Jede Seite nutzt eine von fünf Vorlagen. Gemeinsame Bausteine (neu in
`src/components/layout/`): `PageShell` (Breite, Ränder), `PageHeader` (Titel, ein Satz,
Hauptaktion rechts), `SectionCard`, `EmptyState`, `ActionBar`.

| Vorlage | Breite (`Container`) | Ränder Desktop / Telefon | Beispiele |
|---|---|---|---|
| Liste | `lg` (1140 px) | `xl` / `md` | Meine Netze, Trainings, Agenten-Aktivität |
| Detail | `xl` (1320 px) | `xl` / `md` | Trainings-Ergebnis, Vergleich, geteiltes Netz |
| Editor | randlos | 0 | Netz-Editor, Daten-Aufbereitung |
| Ablauf (Wizard) | `sm` (720 px) im Panel/Modal | `lg` / `md` | Training starten, Daten importieren, Tarif wechseln |
| Einstellungen | `lg` mit Seitennavigation 220 px | `xl` / `md` | Konto, Tarif, API & Agenten |

### 2.1 Listenseite

Desktop:
```
┌ App-Shell ─────────────────────────────────────────────────────────────┐
│                                                                        │
│  Meine Netze                                          [+ Neues Netz]   │  PageHeader (h1 + 1 Primär)
│  Ihre gespeicherten Netze und die, die mit Ihnen geteilt sind.         │
│                                                                        │
│  [Meine 2] [Mit mir geteilt 0]     🔍 Suchen…     [Filter ▾] [Sort ▾]   │  Tabs + Werkzeuge
│  ────────────────────────────────────────────────────────────────────  │
│  ┌──────────────────────┐ ┌──────────────────────┐ ┌────────────────┐  │
│  │ ⬡ Small CNN (MNIST)  │ │ ⬡ Residual block     │ │ ⬡ …            │  │  Karten (Objekte mit Vorschau)
│  │ 12 Schichten · CNN   │ │ 14 Schichten · geteilt│ │                │  │  oder Tabelle (vergleichbare Zeilen)
│  │ Bestes Training 98,6%│ │ noch nicht trainiert  │ │                │  │
│  │ geändert vor 2 Std.  │ │ geändert gestern      │ │                │  │
│  │ [Öffnen]        ⋯    │ │ [Öffnen]        ⋯     │ │                │  │  Sekundär-Button, Rest im ⋯
│  └──────────────────────┘ └──────────────────────┘ └────────────────┘  │
│                                                   ‹ 1 2 3 ›            │
└────────────────────────────────────────────────────────────────────────┘
```

Telefon:
```
┌──────────────────────────────┐
│ Meine Netze                  │
│ [Meine 2] [Geteilt 0]  🔍 ⚙  │  Filter im Bottom-Sheet
├──────────────────────────────┤
│ ⬡ Small CNN (MNIST)        ⋯ │  gestapelte Zeilen statt Tabelle:
│   12 Schichten · 98,6 %      │  Titel, 2 Kennwerte, Status
├──────────────────────────────┤
│ ⬡ Residual block           ⋯ │
│   14 Schichten · geteilt     │
├──────────────────────────────┤
│ [+ Neues Netz              ] │  Hauptaktion in der Aktionsleiste
└──────────────────────────────┘
```

Regeln: Der Leerzustand nutzt `EmptyState` und führt zum nächsten Schritt („Noch kein Netz
gespeichert – mit einem Beispiel beginnen“). Laden zeigt Skelett-Karten bzw. -Zeilen.

### 2.2 Detailseite (Trainings-Ergebnis `/runs/:id`)

Desktop:
```
┌ App-Shell ──────────────────────────────────── ④ Ergebnisse aktiv ─────────┐
│ ‹ Alle Trainings von „Small CNN (MNIST)“                                    │  Brotkrumen / Zurück
│                                                                            │
│  Small CNN (MNIST) · Training 3                   ✓ Fertig  · vor 2 Std.   │
│  MNIST · 6 Epochen · 2 Min. 22 s · 4,8 CPU-Min.                            │
│ ┌──────────────────────────┐                                               │
│ │  98,6 %  Test-Genauigkeit │  „98,6 % der 3000 Testbilder richtig erkannt.“│  EINE Hauptkennzahl
│ └──────────────────────────┘                                               │
│  [▶ Vorhersagen]  [⤓ Gewichte (.pt)]  [Code (.py)]  [Ins Netz laden]   ⋯    │  ActionBar (1 Primär)
│ ─────────────────────────────────────────────────────────────────────────  │
│  Verlauf │ Bewertung │ Erklärung │ Dateien │ Protokoll                      │  Tabs (oder Sprungmarken)
│ ┌──────────────────────────────────────────┐ ┌───────────────────────────┐ │
│ │ Loss / Accuracy pro Epoche               │ │ Kennzahlen                │ │  Inhalt 2/3 + Seitenspalte 1/3
│ │  ╲___                                     │ │ Val-Acc 97,7 % · Loss …   │ │
│ │      ‾‾‾‾‾‾                               │ │ Beste Epoche 4            │ │
│ └──────────────────────────────────────────┘ └───────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────────┘
   ⋯ = Vergleichen · Teilen · Bei Hugging Face veröffentlichen · Löschen (rot, mit Bestätigung)
```

Telefon:
```
┌──────────────────────────────┐
│ ‹ Trainings                ⋯ │
│ Small CNN (MNIST) · Train. 3 │
│ ✓ Fertig · MNIST · 2 Min.    │
│ ┌──────────────────────────┐ │
│ │ 98,6 %  Test-Genauigkeit │ │
│ └──────────────────────────┘ │
│ Verlauf│Bewertung│Erkl.│…  → │  scrollbare Tabs
│ ┌──────────────────────────┐ │
│ │  Kurve                   │ │
│ └──────────────────────────┘ │
├──────────────────────────────┤
│ [▶ Vorhersagen          ] ⤓  │  ActionBar: Primär + Download
├──────────────────────────────┤
│ Daten  Netz  Training ●Ergeb.│
└──────────────────────────────┘
```

### 2.3 Editor-Seite (Fläche + Seitenpanel)

Desktop:
```
┌ App-Shell ──────────────────────────────────────── ② Netz aktiv ───────────────┐
├──────────┬───────────────────────────────────────────────────┬─────────────────┤
│ Schichten│ ✓ Gültig · 421,6 Tsd. Parameter     [Code] [⋯] [▷ Trainieren] │ Eigen-│  Werkzeugleiste: EINE Zeile,
│ 🔍 Suchen │───────────────────────────────────────────────────│ schaften│  Status links, 1 Primär rechts
│ EINGABE  │                                                   │ Conv2d  │
│ ▪ Input  │      ┌─────┐   ┌─────┐   ┌─────┐                  │ 64×14×14│  Panel-Tabs oben:
│ FALTUNG  │      │Input│──▶│Conv │──▶│ReLU │──▶ …             │ ─────── │  [Eigenschaften|Kommentare|Versionen]
│ ▪ Conv2d │      └─────┘   └─────┘   └─────┘                  │ Einstel-│
│ ▪ Pool   │                                                   │ lungen  │  Reihenfolge: Kennzahlen →
│ …        │  [+ − ⤢]                       [Wie die Daten fließen]│ Verbind.│  Einstellungen → Verbindungen
│ 230 px   │                                                   │ ▸ Wie es│  → „Wie es rechnet“ (zu)
│          │                                                   │  rechnet│  330 px
└──────────┴───────────────────────────────────────────────────┴─────────────────┘
```

- Unter `lg` wird das rechte Panel zum Drawer rechts (Desktop) bzw. Bottom-Sheet (Telefon),
  unter `md` die Palette zum Drawer links.
- Die Werkzeugleiste ist eine Container-Query-Komponente: wird sie zu schmal, werden zuerst
  „Code“, „Teilen“ und „Speichern“ zu Symbolen und dann ins ⋯ verschoben. „Trainieren“ behält
  immer seinen Text.
- Speichern: Status statt Button („Gespeichert ✓“ / „Ungespeichert – Speichern“). Bei
  Live-Bearbeitung der Live-Status.
- Die Daten-Aufbereitung (`/data/:id`) nutzt dieselbe Vorlage: links Aufbereitungen und Tabellen,
  Mitte Schritte, rechts Tabelle/Analyse/Bereitschaft. Hauptaktion: `[▷ Mit diesen Daten
  trainieren]`.

Telefon:
```
┌──────────────────────────────┐
│ ▣ Small CNN (MNIST) ▾    (A) │
├──────────────────────────────┤
│ ✓ Gültig · 421,6 Tsd.      ⋯ │  Status + ⋯ (Code, Teilen, Export, Aufräumen)
├──────────────────────────────┤
│ ┌──────────────────────────┐ │
│ │ Input        1×28×28     │ │  senkrechtes Auto-Layout,
│ └────────────┬─────────────┘ │  Knoten in voller Breite,
│ ┌────────────▼─────────────┐ │  Schrift ≥ 12 px
│ │ Conv2d 32 · 3×3  32×28×28│ │
│ └────────────┬─────────────┘ │
│              ▼  …            │
├──────────────────────────────┤
│ [+ Schicht] [⚙ Eigensch.] [▷ Trainieren] │  Aktionsleiste
├──────────────────────────────┤
│ Daten ●Netz  Training  Ergeb.│
└──────────────────────────────┘
```

### 2.4 Ablauf / Wizard (Training starten)

Heute ist das ein langes Formular im Drawer. Ziel: drei Schritte im selben Panel, mit festem
Fuß.

Desktop (Panel rechts, 560 px, oder Modal `lg`):
```
┌ Training: Small CNN (MNIST) ───────────────────────────── ⤢  ✕ ┐
│  ● Daten ───── ○ Einstellungen ───── ○ Prüfen & starten         │  Stepper (3)
│ ─────────────────────────────────────────────────────────────── │
│  Womit soll das Netz lernen?                                     │
│  ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐  │
│  │ ◉ MNIST          │ │ ○ Ihre Datensätze │ │ ○ Zufallsdaten   │  │  passende Vorauswahl,
│  │ passt zu Ihrem   │ │ Field trials …    │ │ nur Funktionstest│  │  Zufallsdaten zuletzt
│  │ Netz (1×28×28)   │ │ + Hochladen       │ │                  │  │
│  └──────────────────┘ └──────────────────┘ └──────────────────┘  │
│  ✓ Bereit: 10 Klassen, 60 000 Bilder.                            │  Prüfergebnis inline
│                                                                  │
│ ─────────────────────────────────────────────────────────────── │
│  ≈ 0,5 CPU-Min. · noch 50 Min. diesen Monat     [Weiter ›]       │  fester Fuß: Kosten + 1 Primär
└──────────────────────────────────────────────────────────────────┘
```
Schritt 2 „Einstellungen“: die drei wichtigsten Felder (Epochen, Lernrate, Batchgröße) mit
Standardwerten, darunter „▸ Erweitert“ (Optimierer, Loss, Early Stopping, Suche …). Nicht
zutreffende Felder werden ausgeblendet statt deaktiviert. Schritt 3: Zusammenfassung,
`[▷ Training starten]`. Erfahrene Leute können mit „Direkt starten“ von Schritt 1 aus
springen.

Telefon: Vollbild, Stepper als „Schritt 1 von 3“, Fuß fest über der Home-Leiste.

### 2.5 Einstellungsseite

Desktop:
```
┌ App-Shell ─────────────────────────────────────────────────────────────┐
│  Einstellungen                                                         │
│ ┌──────────────┐ ┌───────────────────────────────────────────────────┐ │
│ │ Profil       │ │ Tarif & Verbrauch                                 │ │
│ │ Sicherheit   │ │ Free-Tarif                    [Tarife vergleichen]│ │  1 Primär pro Abschnitt,
│ │▶Tarif & Verbr│ │ Rechenzeit  ▓▓▓░░░░░░ 10 / 60 CPU-Min.            │ │  immer rechts im Kopf
│ │ API & Agenten│ │ Speicher    ▓░░░░░░░░ 9,6 MB / 512 MB             │ │
│ │ Aktivität    │ │ ≈ 12 Trainings wie das MNIST-CNN übrig            │ │
│ │ Ihre Daten   │ │ Monatsbudget  [Budget festlegen]                  │ │
│ │ ──────────── │ └───────────────────────────────────────────────────┘ │
│ │ Konto löschen│                                                       │
│ └──────────────┘                                                       │
└────────────────────────────────────────────────────────────────────────┘
```
Telefon: Die Abschnitts-Navigation wird zur Liste (erste Ebene), jeder Abschnitt eine eigene
Ansicht mit „‹ Einstellungen“.

---

## 3. Hauptablauf und Hauptaktion pro Ansicht

```
 ① Daten              ② Netz               ③ Training             ④ Ergebnisse           ⑤ Nutzen
 Tabelle/Bilder  ──▶  Schichten bauen  ──▶ Daten + Einstellungen ──▶ Kennzahl, Kurven ──▶ Vorhersagen,
 aufbereiten          und prüfen           starten, zusehen        Bewertung, Erklärung    Gewichte, Code
 [▷ Mit diesen        [▷ Trainieren]       [▷ Training starten]    [▶ Vorhersagen]         [⤓ Herunterladen]
   Daten trainieren]                        läuft: [Ergebnisse
                                            ansehen] · Stoppen
```

| Ansicht | Hauptaktion (gefüllt) | Sekundär | Wenn blockiert |
|---|---|---|---|
| Daten (Aufbereitung) | Mit diesen Daten trainieren | Exportieren, Schritt hinzufügen | „Zielspalte wählen“ als Hauptaktion, solange keine gesetzt ist |
| Netz (Editor) | Trainieren | Code, Teilen, ⋯ | Bei Problemen: „1 Problem ansehen“ (rot umrandet, nicht gefüllt); Trainieren bleibt sichtbar, ist aber deaktiviert, mit Grund im Tooltip |
| Training (Einrichten) | Training starten (bzw. Weiter) | Abbrechen | Bei Limit: „Tarife vergleichen“ wird Hauptaktion (LimitNotice) |
| Training (läuft) | Ergebnisse ansehen | Stoppen (Tertiär, mit Bestätigung) | – |
| Ergebnisse (Training) | Vorhersagen | Gewichte, Code, Ins Netz laden, ⋯ | Training fehlgeschlagen: „Fehler ansehen“ + „Erneut starten“ |
| Trainings (Liste) | Neues Training | Vergleichen (ab 2 gewählt) | Leer: „Netz öffnen und trainieren“ |
| Meine Netze | Neues Netz | Aus Beispiel beginnen | – |
| Einstellungen | je Abschnitt eine | – | – |

Die Schritt-Leiste zeigt Fortschritt und Blockaden: ② rot mit „1“, wenn das Netz Fehler hat; ③
mit Spinner und „Epoche 4/30“, solange ein Training läuft, auf jeder Seite der App.

---

## 4. Komponentenregeln

### 4.1 Buttons
- **Primär** (`variant="filled"`, Farbe `brick`): genau einer pro Ansicht bzw. pro Dialog. Immer
  mit Text, Verb zuerst („Training starten“, nicht „Start“).
- **Sekundär** (`variant="default"`): weitere Aktionen in Kopf- und Aktionsleisten.
- **Tertiär** (`variant="subtle"`): Links-artige Aktionen in Karten und Tabellen („Alle
  anzeigen“, „Zurücksetzen“).
- **Destruktiv**: im ⋯-Menü (`Menu.Item color="red"`) oder in einer eigenen Gefahrenzone
  (Einstellungen › Konto löschen). Der eigentliche Löschen-Button sitzt im
  Bestätigungsdialog (`color="red"`, filled) und nennt das Objekt („‚Training 3‘ löschen“). Nie neben
  Download-Buttons.
- **`light`-Variante** nur für Auswahl-Chips und Filter, nicht für Aktionen.
- **Größen**: `md` in Seitenköpfen, Werkzeug- und Aktionsleisten, `sm` in Karten, Formularen und
  Dialogen, `compact-sm` nur in Tabellenzeilen. `xs`/`compact-xs` entfallen.
- **Symbol-Buttons** (`ActionIcon`): nur für Allgemeinbekanntes (Schließen, ⋯, Zoom, Kopieren),
  immer mit Tooltip und `aria-label`.
- **Lila (`grape`) entfällt** als Aktionsfarbe. „Erklären“ wird eine normale Sekundär-Aktion.

### 4.2 Panel, Drawer, Modal, Seite: wann was

| Muster | Wofür | Beispiele |
|---|---|---|
| **Seite** (eigene URL) | Alles, was man wieder aufruft, teilt oder vergleicht | Trainings-Ergebnis, Trainings, Vergleich, Einstellungen, Netze |
| **Seitenpanel** (fest, nicht modal) | Kontext zum Gegenstand im Editor, parallel zur Arbeit | Eigenschaften, Kommentare, Versionen, Palette |
| **Drawer** (modal, seitlich) | 1. Seitenpanels auf kleinen Bildschirmen. 2. Eine Aufgabe, bei der der Editor im Blick bleiben soll | Training einrichten und Live-Fortschritt |
| **Modal** (zentriert) | Kurze, fokussierte Entscheidung oder Eingabe, die den Ablauf unterbricht | Bestätigen, Teilen, Datei importieren, Token anlegen, Beispiel wählen |
| **Bottom-Sheet** (Telefon) | Drawer und Filter auf dem Telefon | Eigenschaften, Filter, ⋯-Aktionen |
| **Menü** | Höchstens 8 kurze Einträge, keine Erklärtexte | ⋯, Konto, Netz-Umschalter |

Faustregel: Wenn der Inhalt länger als ein Bildschirm ist **und** man ihn wiederfinden will, ist
es eine Seite.

### 4.3 Leer-, Lade- und Fehlerzustände
- **Leer**: `EmptyState` mit Symbol (40 px, `light`), Titel (h3), ein Satz, eine Hauptaktion,
  optional ein Link „Wie geht das?“ (Anleitung). Immer zum nächsten Schritt im Ablauf.
- **Laden**: Skelette für Listen, Karten und Tabellen. Ein Loader im Button bei Aktionen. Ein
  ganzseitiger Loader nur unter 1 s, danach mit Text („Lade Trainings …“).
- **Fehler**: `Alert color="red"` inline, wo der Fehler entstand: Klartext („Der Server hat nicht
  geantwortet.“), eine Aktion („Erneut versuchen“), technische Details eingeklappt („Details: HTTP
  500 …“). Eine gemeinsame Funktion `friendlyError()` bildet API-Fehler auf Texte ab.
- **Feldfehler**: am Feld (`error`-Prop), nicht als Notification.

### 4.4 Benachrichtigungen
- **Toast** (Mantine Notifications) nur für Ergebnisse im Hintergrund: „Gespeichert“, „Training
  fertig – Ergebnisse ansehen“ (mit Link), „Link kopiert“. Schließt nach 4 s, Fehler bleiben
  stehen.
- Ort: Desktop oben rechts unter dem Kopf, Telefon unten über der Navigation.
- Keine Toasts für Fehler, die eine Entscheidung brauchen, die gehören inline.
- Laufende Trainings zeigt die Schritt-Leiste dauerhaft, kein Toast.

### 4.5 Tabellen oder Karten
- **Tabelle**: gleichartige Zeilen mit drei oder mehr vergleichbaren Werten (Trainings, Tokens,
  Aktivität, Klassen-Metriken). Sortierbar, erste Spalte Name, letzte Spalte ⋯.
- **Karten**: Objekte mit Vorschau oder wenigen Kennwerten (Netze, Datensätze, Tarife).
- **Telefon**: Tabellen werden gestapelte Zeilen (Titel, zwei Kennwerte, Status-Badge, ⋯). Breite
  Daten-Tabellen (Aufbereitung) dürfen seitlich scrollen, mit fester erster Spalte.

### 4.6 Formulare
- Beschriftung über dem Feld, Hilfetext darunter (`description`), höchstens ein Satz. Längere
  Erklärungen hinter ⓘ.
- Desktop: zwei Spalten nur für kurze Zahlenfelder, sonst eine. Telefon immer eine.
- Selten Genutztes unter „▸ Erweitert“. Nicht Zutreffendes ausblenden und durch einen Satz
  ersetzen („Die Aufteilung kommt aus der Aufbereitung.“).
- In Drawer, Modal und Wizard ein fester Fuß mit der Hauptaktion rechts und „Abbrechen“ links
  daneben.
- Speichern: automatisch, wo es geht (Aufbereitung, Netz bei Live), sonst ein Button pro Formular,
  aktiv erst bei Änderung.

### 4.7 Status-Badges
Satzschreibung (`tt: 'none'` im Theme), Pille (`radius="xl"`), feste Farben:

| Status | Farbe | Symbol |
|---|---|---|
| Wartet | `yellow` | ◷ |
| Läuft | `blue` | Spinner |
| Fertig | `green` | ✓ |
| Fehlgeschlagen | `red` | ! |
| Gestoppt | `gray` | ■ |

---

## 5. Tokens (Mantine-Theme)

Mantine-Standardwerte bleiben die Grundlage. Neu sind die **Verwendungsregeln** und einige
Theme-Einträge in `src/theme.ts`.

### 5.1 Abstände (`theme.spacing`, Mantine-Standard)

| Token | px | Verwendung |
|---|---|---|
| `xs` | 10 | Abstand Symbol ↔ Text, eng gruppierte Chips |
| `sm` | 12 | Felder in einem Formular, Zeilen einer Liste |
| `md` | 16 | Innenabstand von Karten, Seitenrand Telefon, Abstand zwischen Karten |
| `lg` | 20 | Abstand zwischen Formular-Gruppen, Innenabstand Drawer |
| `xl` | 32 | Abstand zwischen Seitenabschnitten, Seitenrand Desktop |

Neu (CSS-Variablen in `cssVariablesResolver`): `--app-page-pad` (md → xl ab `sm`),
`--app-section-gap` (xl), `--app-toolbar-h` (48 px), `--app-header-h` (56 px). Feste px-Werte in
`*.module.css` (heute 397) schrittweise durch `var(--mantine-spacing-*)` ersetzen.

### 5.2 Schrift (`theme.fontSizes`, `theme.headings`)

| Rolle | Element | Mantine | px |
|---|---|---|---|
| Seitentitel | `Title order={1} size="h2"` | `h2` | 26 |
| Abschnitt | `Title order={2} size="h4"` | `h4` | 18 |
| Karten-/Paneltitel | `Title order={3} size="h5"` | `h5` | 16 |
| Hauptkennzahl | `Text fz={32} fw={700}` (neu: `theme.other.kpi`) | – | 32 |
| Fließtext App | `Text size="sm"` | `sm` | 14 |
| Fließtext Lesen (Anleitung, Einstellungen-Erklärung) | `Text size="md"` | `md` | 16 |
| Metadaten, Legenden | `Text size="xs" c="dimmed"` | `xs` | 12 |
| Code, Formen | `ff="monospace"` `size="xs"` bis `sm` | – | 12–14 |

Regel: `xs` nur für Metadaten unter einem Wert, nicht für Erklärsätze. Ab Ebene 4 keine
Überschrift, sondern fetter Text.

### 5.3 Farben und Rollen

| Rolle | Hell | Dunkel | Mantine |
|---|---|---|---|
| Primär / Akzent | `brick-6` #3d36db | `brick-5` #4a42dc (gefüllt), Text `ANCHOR_DARK` | `primaryColor: 'brick'`, neu: `primaryShade: { light: 6, dark: 5 }` |
| Erfolg | `green` (`LIGHT_INK.green`) | `green` | Status „Fertig“, „Bereit“ |
| Warnung | `yellow` (`LIGHT_INK.yellow`) | `yellow` | Hinweise, Limits nahe |
| Fehler / Gefahr | `red` (`red-8` filled) | `red` | Fehler, Löschen |
| Info / läuft | `blue` | `blue` | Status „Läuft“, Hinweise |
| Neutral-Flächen | `gray-0` Panel, `white` Seite | `dark-7` Seite, `dark-6` Panel | `--mantine-color-body`, `default` |
| Linien | `--mantine-color-default-border` | dto. | – |
| Schicht-Kategorien | `CATEGORY_COLORS` (bleibt) | dto. | nur auf Fläche und Palette |
| Diagramme | `--chart-*` (bleibt) | dto. | nur in Diagrammen |

`grape` (Lila) nur noch als Kategorie-Farbe („Classical models“), nicht für Aktionen.

**Dunkel:** Alerts und ausgewählte Elemente bekommen eine dezente Tönung statt Vollfläche, z. B.
`--alert-bg: color-mix(in srgb, var(--mantine-color-{c}-filled) 14%, var(--mantine-color-body))`
plus 3-px-Rand links in der Farbe. Ausgewählte Tabellenzeilen: `brick` mit 12 % und
Rand.

### 5.4 Radius

| Token | px | Verwendung |
|---|---|---|
| `sm` | 4 | Code-Chips, Tabellenzellen-Badges |
| `md` (`defaultRadius`) | 8 | Buttons, Felder, Karten, Knoten |
| `lg` | 16 | Modals, Drawer-Ecken (Telefon-Sheet oben) |
| `xl` | 32 | Pillen: Badges, Status, Avatare |

### 5.5 Höhe / Schatten

| Ebene | Mantine | Verwendung |
|---|---|---|
| 0 | kein Schatten, `withBorder` | Karten, Panels (flach mit Rand) |
| 1 | `shadow="xs"` | schwebende Elemente auf der Fläche (Leer-Karte, „Wie die Daten fließen“) |
| 2 | `shadow="md"` | Menüs, Popover, Tooltips |
| 3 | `shadow="xl"` | Modals, Drawer, Bottom-Sheet |

### 5.6 Theme-Ergänzungen (Vorschlag für `src/theme.ts`)

```ts
primaryShade: { light: 6, dark: 5 },
components: {
  Badge: Badge.extend({ defaultProps: { tt: 'none', radius: 'xl', variant: 'light' } }),
  Paper: Paper.extend({ defaultProps: { withBorder: true, radius: 'md' } }),
  Button: Button.extend({ defaultProps: { size: 'sm' } }),
  Title: Title.extend({ defaultProps: { textWrap: 'balance' } }),
  // Alert im Dunkeln dezent (über cssVariablesResolver.dark oder Alert.extend({ vars }))
},
other: { kpiSize: 32, headerHeight: 56, toolbarHeight: 48 },
```

Die Landing (`landing.css`) übernimmt dieselben Werte: `--accent` = `brick-6`, Radius 8/16, die
gleichen Grautöne (das ist schon so). Neu: `data-theme` aus der App-Einstellung (siehe Audit F2).

---

## 6. Wording-Regeln EN/DE

### 6.1 Glossar

| Begriff (DE) | EN | Bedeutung | Nicht verwenden |
|---|---|---|---|
| **Netz** | network | Das, was man im Editor baut (Architektur), gespeichert oder nicht | DE „Netzwerk“; „Modell“ für das ungetrainte Netz; Panel-Titel „Modell“ → „Netz“ |
| **Modell** | model | Ein **trainiertes** Netz (Gewichte) bzw. ein klassisches Modell (SVM, Gradient Boosting) als Baustein | für die Architektur im Editor |
| **Schicht** | layer | Ein Knoten im Netz | DE „Layer“, „Baustein“ (nur Marketing: „Bausteine/bricks“ auf der Landing) |
| **Editor** | editor | Die Bauansicht `/app` | EN „Builder“ (Navigation, Texte) |
| **Training** (Plural **Trainings**) | run (Plural runs); der Vorgang: training | Ein einzelnes Training mit Ergebnis | DE „Lauf/Läufe“ (Nav „Läufe“ → „Trainings“) |
| **Training starten** | Start training | Die Aktion | „Trainieren“ nur als Button im Editor (Verb) |
| **Ergebnisse** | Results | Schritt ④, Kennzahlen eines Trainings | „Runs“ als Schritt-Name |
| **Suche** | search | Hyperparameter-Suche | „Tuning“ in der Oberfläche |
| **Tabelle** | table | Eine importierte Datei (CSV, Excel …), roh | „Datenquelle“, „data source“ |
| **Aufbereitung** | preparation | Schritte, die aus einer Tabelle Trainingsdaten machen | „Vorbereitung“, „Pipeline“ |
| **Datensatz** | dataset | Was ein Netz trainieren kann (mit Zielspalte und Aufteilung), aus Aufbereitung oder hochgeladen | „Ihre Daten“ als Tab-Name → „Ihre Datensätze“ |
| **Mitgelieferte Datensätze** | Sample datasets | MNIST, Fashion-MNIST, Shapes … | „Eingebaut“, „Built-in“ |
| **Zufallsdaten (Funktionstest)** | Random test data | Prüft nur, ob das Netz lernen kann | „Demodaten“, „Demo data“ |
| **Zielspalte** | target column | – | „Label“ (außer im Code) |
| **Aufteilung** | split | Training / Validierung / Test | „Split“ im deutschen Text |
| **Vorhersage** | prediction | – | „Inferenz“ |
| **Gewichte** | weights | Die Datei `.pt` | – |
| **Exportieren** | Export | Netz als Code oder JSON aus der App bringen | für Downloads der Dateien eines Trainings |
| **Herunterladen** | Download | Dateien eines Trainings | – |
| **Teilen** | Share | Personen einladen, Link | – |
| **Versionen** | History | Gespeicherte Stände eines Netzes | „Verlauf“ (Kollision mit Trainingsverlauf) |
| **Tarif** | plan | Free, Starter, Plus, Pro (Namen bleiben) | „Tarif Free“ → „Free-Tarif“ |
| **Rechenzeit** | compute | in CPU-Minuten/-Stunden | – |
| **API & Agenten** | API & agents | Tokens, MCP-Apps | „API-Token“ als Seitenname |

### 6.2 Stilregeln
1. **Anrede**: In der App bleibt „Sie“ (wie heute, auch auf der Landing). Durchgehend, auch
   in Fehlern.
2. **Buttons**: Verb zuerst, höchstens drei Wörter, Satzschreibung („Training starten“, „Netz
   speichern“). „…“ nur, wenn ein Dialog folgt.
3. **Ein Begriff pro Ding** laut Glossar, in beiden Sprachen gleich gebaut (EN „Start training“ ↔
   DE „Training starten“).
4. **Keine Mischsprache**: Keine englischen Satzteile im deutschen Text. Server-Texte kommen als
   ganze übersetzte Sätze (Plural mit `ngettext`). Fachbegriffe, die als Code-Namen erscheinen
   (Conv2d, ReLU, Adam), bleiben im Original und stehen in `code`.
5. **Zahlen** im Format der Sprache (98,6 % / 98.6%; 421,6 Tsd. / 421.6k), Einheiten mit
   Leerzeichen.
6. **Kurz zuerst**: der erste Satz sagt, was passiert. Erklärungen gehören hinter ⓘ oder
   „Mehr“.
7. **Fehler**: was passiert ist und was man tun kann, ohne HTTP-Codes im Haupttext.
8. **Prüfung**: ein Test in `i18n.test.tsx`, der verbotene Wörter in `locales/de` (Netzwerk,
   Lauf, Läufe, Demodaten, Eingebaut, Builder) und in `locales/en` (Builder) meldet.

---

## 7. Migrationsplan

Kleine Schritte, jeder ein eigener PR mit Tests und Screenshots (`landing/screenshots` danach neu
aufnehmen, wo Bilder betroffen sind). Reihenfolge nach Wirkung pro Aufwand.

### Phase 1: Weg zum ersten Modell freiräumen (je S, zusammen etwa 1 Woche)

1. **PR „Trainieren ist die Hauptaktion“**: `builder/Toolbar.tsx`: Trainieren gefüllt, mit Text auch
   auf dem Telefon, Export sekundär. `i18n/locales/*/builder.ts`: „bereit zum Training“. Die Tour
   endet mit „Jetzt trainieren“. *Erfolg:* im Editor genau ein gefüllter Button.
   ✅ erledigt (#144 und dieser PR: „bereit zum Training“). Offen: die Tour endet noch mit
   „Fertig“ statt „Jetzt trainieren“.
2. **PR „Passende Daten vorwählen“**: `training/settings.ts` + `BuilderPage.tsx`: `matchingBuiltin`
   immer anwenden, wenn keine eigene Wahl gespeichert ist. „Demodaten“ umbenennen und ans Ende.
   *Erfolg:* MNIST-Beispiel → Train → MNIST ist gewählt.
   ✅ erledigt (dieser PR): die Wahl wird je Netz gemerkt; „Zufällige Testdaten“ zuletzt.
3. **PR „Training gehört zu Netz“**: Drawer-Titel = Name des Trainings. Hinweis + „Netz dieses
   Trainings laden“, wenn Training und Fläche nicht zusammenpassen. Aktionsleiste (Vorhersagen · Gewichte · ⋯) direkt
   unter der Zusammenfassung in `RunView.tsx`, Löschen ins ⋯.
   ✅ erledigt (dieser PR); auch „Stoppen“ steht in der Aktionsleiste.
4. **PR „Telefon-Kopf“**: Registrieren statt Anmelden auf dem Telefon (`AppHeader.tsx`), Werkzeugleiste
   ohne abgeschnittene Labels (Container Query in `Toolbar.module.css`).
   ✅ erledigt (dieser PR).

### Phase 2: Gemeinsames Gerüst (M, etwa 2 Wochen)

5. **PR „Layout-Bausteine“**: `components/layout/` mit `PageShell`, `PageHeader`, `SectionCard`,
   `EmptyState`, `ActionBar`. Theme-Ergänzungen (Badge, Paper, `primaryShade`, Alert dunkel).
   Noch keine Seite umgebaut, nur Storybook-artige Tests.
6. **PR „Listen auf die Vorlage“**: Meine Netze (`/networks`, Karten mit „Bestes Training“), Trainings,
   Agenten-Aktivität auf Listen-Vorlage, Leerzustände nach Regel. Redirect `/projects`.
7. **PR „Einstellungen“**: `/settings` mit Abschnitts-Navigation. Konto, Tarif & Verbrauch (zusammengelegt),
   API & Agenten (heute `/tokens`), Aktivität. Redirects von `/account`, `/tokens`, `/activity`.
   Kontomenü verschlanken, echte Links.

### Phase 3: Der sichtbare Ablauf (M–L, etwa 3 Wochen)

8. **PR „Ergebnisseite“**: Route `/runs/:id`, `RunView` als Detailseite mit Kopf (eine Hauptkennzahl),
   Aktionsleiste und Tabs. Drawer verlinkt dorthin. `/runs` öffnet die Seite statt des Editors.
9. **PR „Schritt-Leiste“**: Daten · Netz · Training · Ergebnisse im App-Kopf mit Status. Netz-Umschalter
   am Netznamen. Untere Navigation auf dem Telefon. „Builder“ → „Editor“ (EN).
10. **PR „Training als Wizard“**: SetupView in drei Schritte mit festem Fuß und Kostenzeile.
    Nicht zutreffende Felder ausblenden.

### Phase 4: Feinschliff (je S–M)

11. **PR „Wording“**: Glossar umsetzen (Schlüssel in `locales/*`), Test auf verbotene Wörter.
    Backend-Zusammenfassungen als ganze Sätze (`backend/brickdnn/data/steps/*.py`,
    `django.po`).
    Teilweise erledigt (dieser PR): „Lauf/Läufe“ → „Training/Trainings“, „Demodaten“ →
    „Zufällige Testdaten“, „Versionen“ statt „Verlauf“, „Schicht“ statt „Baustein“ in den
    Erklärungen, „Aufbereitung“ statt „Pipeline“, „Free-Tarif“; Test auf „Lauf“, „Läufe“ und
    „Demodaten“; Auffüllen und Datumsbestandteile als ganze Sätze. Offen: „Builder“ → „Editor“
    (EN, mit Schritt 9), „Eingebaut“ → „Mitgelieferte Datensätze“, „Ihre Daten“ → „Ihre
    Datensätze“, Panel-Titel „Modell“ → „Netz“, „Label“ → „Zielspalte“, „Datenquelle“, die
    übrigen Schritt-Zusammenfassungen und der Rest der verbotenen Wörter im Test.
12. **PR „Telefon-Editor“**: senkrechtes Auto-Layout unter `sm`, Mindestzoom, Bottom-Sheets.
13. **PR „Preise aus einer Quelle“**: eine Preis-Komponente für EN und DE; „≈ N Trainings wie …“ pro
    Tarif. Landing folgt der Design-Wahl der App.
14. **PR „Dunkler Modus“**: dezente Alerts und Auswahlen, Primär `brick-5`.

**Zuerst umbauen:** Editor-Werkzeugleiste und Training-Panel (Phase 1), weil dort neue Leute
ankommen. Danach die Listen (einfach, viel Wiederverwendung) und zuletzt der große Umbau mit
Ergebnisseite und Schritt-Leiste.
