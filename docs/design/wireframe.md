# Brick DNN: vereinheitlichtes Wireframe und Muster

Zielbild für die App (`frontend/src`), abgestimmt mit der Landing (`frontend/landing`). Es ist
bewusst nah am heutigen Stand: gleiche Technik (Mantine 9, React Router), gleiche Farben, vieles
wird nur umgehängt statt neu gebaut. Die Befunde dazu stehen in [`ux-audit-2026-12.md`](ux-audit-2026-12.md). Eine Ansicht der
Wireframes zum Durchblättern (hell/dunkel, Desktop und Telefon nebeneinander) ist
[`wireframe.html`](wireframe.html).

Das Aussehen (Farben, Schriften, Radius, Tiefe, Bewegung) legt das Design-Konzept „Atelier“ fest
([`design-concept.md`](design-concept.md)); es baut auf diesem Wireframe auf. Wo es davon
abweicht (dort Abschnitt 13), ist dieses Dokument nachgezogen.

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
- Gäste sehen statt (A)▾: `Anmelden` (Tertiär) und `Registrieren` (Sekundär, umrandet): die
  Hauptaktion der Seite bleibt der eine gefüllte Button der Ansicht (4.1; Entscheidung von
  Alexander, Dezember 2026; zuerst war „Kostenlos registrieren“ gefüllt gezeichnet).

**Umgesetzt (Atelier-Schritt 9, `src/components/flow/`):**

- Die Schritt-Leiste zeigen Angemeldete und Gäste auf allen Seiten außer Anmelden, Registrieren,
  Passwort, E-Mail-Bestätigung und OAuth; Gäste sehen sie mit den Beispielen der Gast-Demo (1.5;
  bis dahin sahen sie keine, Konzept 15.6). „Hier“ ist der Schritt der
  Seite: `/data*` Daten, `/app` Netz (bei offenem Trainings-Panel Training), `/runs` und
  `/runs/:id` Ergebnisse; auf anderen Seiten (Meine Netze, Konto …) ist keiner markiert.
- Zustände aus echten Daten (`useFlowStatus`): Daten ✓, sobald für das Netz Daten gewählt sind
  (ein mitgelieferter Datensatz, auch der passende, den das Panel vorwählt, oder ein eigener;
  Zufallsdaten zählen nicht); Netz ✓ gültig, „!“ mit „N Probleme“; Training läuft (Bogen und
  „Epoche 4/30“ wie im Panel, bei Suche oder klassischem Modell dessen Fortschrittstext) mit dem
  aktiven Training des Kontos oder des Netzes, ✓ ab einem abgeschlossenen Training des Netzes;
  Ergebnisse mit der Zahl der beendeten Trainings des Netzes und „1 neu“ nach einem Abschluss,
  bis man Ergebnisse ansieht. Ein Training gehört zum Netz über dessen id, ungespeichert über
  den Namen. Im Editor kommen die Zustände vom Editor selbst; auf anderen Seiten von dem, was
  er zuletzt meldete, nach einem Neuladen aus dem Arbeitsstand im Browser (eine Prüfung beim
  Server) und der Trainings-Liste (alle 5 s, solange eines läuft).
- Ziele: Daten `/data`, Netz `/app`, Training `/app` mit offenem Panel (im Editor öffnet bzw.
  schließt der Klick das Panel ohne Navigation), Ergebnisse das neueste Ergebnis des Netzes
  (`/runs/:id`, sonst `/runs?project=`).
- **Netz-Umschalter:** im Editor ist der Name ein Feld (umbenennen wie bisher, Enter beendet,
  Escape stellt zurück), daneben ▾ als Menü; auf den anderen Seiten ist der Name selbst der
  Knopf. Menü: Umbenennen (Editor), zuletzt geänderte Netze (5, nach `updated_at`, da der
  Server „geöffnet“ nicht kennt), Alle Netze …, Neues Netz, Aus einem Beispiel beginnen … (der
  Beispiel-Dialog von Meine Netze), Netz importieren (JSON) …. Gäste haben ihn nur im Editor
  (ohne die gespeicherten Netze).
- **Hilfe ?:** Einführung in den Editor (Gäste die kurze Einführung, Konten die Erste-Schritte-
  Tour; von anderen Seiten im Editor), Anleitungen ↗, Beispiele ↗, brickdnn.com ↗, Quellcode
  auf GitHub ↗, Rechtliches; Gäste zusätzlich Preise, auf dem Telefon Anmelden und überall, wo
  die Schritt-Leiste steht, Sprache und Design (sie haben neben Leiste, „Anmelden“ und
  „Registrieren“ keinen Platz im Kopf; auf Seiten ohne Leiste stehen sie dort wie bisher).
  Tastenkürzel und Kontakt gibt es noch nicht (Kontakt steht im Impressum). Sprache und
  Design haben Angemeldete im Konto-Menü (1.3); GitHub und das Rechtliches-Menü sind aus dem
  Kopf in die Hilfe gewandert.
- Bis 1200 px steht neben der Leiste nur das Logo-Zeichen; der Umschalter ist höchstens 220 px.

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

- Die Aktionsleiste (`ActionBar sticky`, `components/layout`) schwebt als erhöhte Karte
  (Haarlinie, Radius 16, Schatten 2) `--app-float` über dem unteren Rand bzw. der Navigation,
  56 px hoch; die Hauptaktion füllt sie, daneben höchstens zwei Symbol-Buttons (die erste
  Sekundär-Aktion mit Symbol und ⋯). `PageShell` hält unten Platz für sie frei. Hat eine Seite
  ihre Hauptaktion im `PageHeader`, wandert sie auf dem Telefon von selbst hierher.
- Kein ☰-Menü mehr: Seiten sind die vier Schritte unten, alles andere steckt im Konto-Menü.
- Gäste: oben rechts `Registrieren` (Sekundär, umrandet) statt (A); unten dieselbe Navigation mit
  der Gast-Demo (1.5).
- Sprache und Design liegen im Konto-Menü (Gäste: im Hilfe-Abschnitt des Menüs ⋯).
- ✅ Umgesetzt (Atelier-Schritt 9): Kopf mit Logo-Zeichen, Umschalter, „?“ und Konto (Gäste
  „Registrieren“, Anmelden im „?“); unten `BottomSteps` (56 px plus Home-Leiste, Symbol 20 px,
  Name 11/550; hier: Akzent hell als Fläche, Akzent-Text; erledigt: 7-px-Punkt in Erfolg, neue
  Ergebnisse in Akzent; läuft: kleiner Bogen; Probleme: kleines „!“). Solange sie da ist, trägt
  `<html>` `data-bottom-nav`; `global.css` setzt dann auf dem Telefon `--app-bottom-nav-h`
  (56 px, darüber schwebt die `ActionBar`) und `--app-bottom-nav-room` (mit Home-Leiste): der
  Hauptbereich endet darüber, Editor und Datenseite sind um so viel niedriger (`PAGE_HEIGHT` in
  `AppHeader.tsx`), Toasts stehen darüber.

### 1.3 Konto-Menü

```
┌──────────────────────────────┐
│ ada · Free-Tarif             │
│ ◔ 10 von 60 CPU-Min.         │  Verbrauch, Klick → Einstellungen › Tarif & Verbrauch
│   ▓▓▓░░░░░░░                 │  (/settings/plan)
│ ◇ Tarife vergleichen         │  /pricing, wo der Server Tarife verkauft (Konzept 15.7)
├──────────────────────────────┤
│ Einstellungen                │  /settings
│ API & Agenten                │  /settings/agents
│ Agenten-Aktivität   2 warten │  /settings/activity (wartende Freigaben als Zahl in Akzent-
│                              │  Text, sonst „vor 5 Min.“)
├──────────────────────────────┤
│ Sprache        [EN | DE]     │
│ Design   [Hell|Dunkel|Auto]  │
├──────────────────────────────┤
│ Abmelden                     │
└──────────────────────────────┘
```

Alle Einträge sind echte Links (`component={Link}`), damit sie sich in einem neuen Tab öffnen
lassen. Umgesetzt mit Umsetzungsplan-Schritt 8 (`components/AccountMenu.tsx`); anders als
zuerst gezeichnet:

- **„Tarife vergleichen“ steht immer**, wo der Server Tarife verkauft (außer für Konten ohne
  Grenzen), nicht erst ab 80 % oder im Free-Tarif: Sobald „Preise“ aus dem Kopf verschwindet
  (Schritt 9), ist das Menü der Weg dorthin für Angemeldete (Konzept, Entscheidung 15.7).
- **„2 warten“ steht bei „Agenten-Aktivität“**, nicht bei „API & Agenten“: Entschieden wird dort
  (die Freigaben oben auf der Aktivität). Ebenso in der Navigation der Einstellungen.
- Sprache und Design sind zwei kleine Segmente aus `menuitemradio`-Einträgen; die Pfeiltasten
  laufen durch sie wie durch die übrigen Einträge, das Menü bleibt beim Umschalten offen.
- „Meine Netze“ und „Datenaufbereitung“ stehen nicht mehr im Menü (sie sind Seiten des Kopfs
  bzw. später der Schritt-Leiste, Audit A4).

### 1.4 Routen

| Heute | Ziel | Bemerkung |
|---|---|---|
| `/app` | `/app` | Editor (Schritt ②). Training bleibt als Panel hier. |
| `/data/:prepId?` | `/data/:prepId?` | Schritt ①, unverändert. |
| – | `/data/labels/:id` | **neu** (Labeling-Schritt L3): Bilder kennzeichnen, Schritt ①, Editor-Vorlage. |
| `/projects` | `/networks` | Liste „Meine Netze“, Redirect von `/projects` (mit `?tab=`). ✅ |
| `/runs` | `/runs` | Schritt ④ als Liste, mit Filter `?network=`. |
| – | `/runs/:id` | **neu**: Ergebnisseite eines Trainings (seit Atelier-Schritt 10; der Abschnitt des Registers steht in `?tab=`). |
| `/account`, `/tokens`, `/activity` | `/settings`, `/settings/agents`, `/settings/activity` | eine Einstellungsseite mit Abschnitts-Navigation, Redirects behalten (mit Query und Fragment). ✅ Jeder Abschnitt hat eine Adresse: `/settings/profile`, `security`, `plan`, `agents`, `activity`, `data`, `delete`; `/settings` zeigt auf breiten Bildschirmen das Profil, auf dem Telefon die Liste. |
| `/pricing` (EN, App) + `/de/preise/` (Landing) | eine Quelle | ✅ eine Datenquelle und eine Karten-Logik (Migrationsplan Schritt 13). |

`/data`, `/runs` und `/runs/:id` sind seit der Gast-Demo (1.5) auch ohne Konto offen; sie zeigen
Gästen die Beispiele des Servers.

### 1.5 Gäste: die Demo

Wer nicht angemeldet ist, sieht dieselbe App mit den Beispielen des Servers, statt nur eines
Editors mit Anmelde-Hürde dahinter (Wunsch von Alexander, Dezember 2026). Eigene Daten,
Trainings und alles, was Rechenzeit oder Speicher kostet, brauchen ein Konto.

- **Kopf:** Schritt-Leiste (Desktop) bzw. untere Navigation (Telefon) wie für Konten. Daten ✓,
  wenn ein mitgelieferter Datensatz zum Netz passt (Small CNN → MNIST); Netz wie im Editor;
  Training ✓, sobald der Server fertige Beispiele hat; Ergebnisse mit der Zahl der Beispiele
  („3 Beispiele“ für Screenreader), Ziel das Beispiel des Netzes auf der Fläche (über den Namen,
  wie ungespeicherte Netze ihre Trainings finden), sonst `/runs`. Ohne Arbeitsstand im Browser
  zählt das Netz, das der Editor beim ersten Besuch öffnet (Small CNN, MNIST). Rechts „?“
  (mit Sprache und Design), `Anmelden`, `Registrieren`; auf dem Telefon nur `Registrieren`
  (Entscheidung 15.6). `Registrieren` ist Sekundär (umrandet), damit jede Ansicht genau eine
  gefüllte Hauptaktion hat (4.1). Den Netz-Umschalter haben Gäste weiter nur im Editor.
- **Notiz** auf jeder Ansicht der Demo (4.7, `GuestNote`): Zeichen „Hinweis“, Leitwort „Sie sehen
  Beispiele.“, Satz „Melden Sie sich an, um eigene Daten hochzuladen, zu trainieren und
  Ergebnisse zu behalten.“, Link „Kostenloses Konto erstellen“ (zurück auf dieselbe Seite). Im
  Trainings-Panel ohne Link, dort steht „Noch kein Konto? Kostenlos registrieren“ im Fuß.
- **① Daten** (`/data/:id`): die Beispiel-Tabelle „Field trials 2021–2024“ (dieselbe wie auf den
  Bildern der Landing) mit ihrer Aufbereitung, nur ansehen: Schritte, Tabelle, Analyse,
  Bereitschaft. Seitenleiste „Beispiele“ und „Beispiel-Tabellen“ ohne Aktionen, Marke „Beispiel“
  statt „Nur ansehen“, kein Import, kein Exportieren-Menü, Dateien lassen sich nicht ablegen.
  Hauptaktion `[Anmelden, um zu trainieren]`. Der Server rechnet nur die gespeicherte
  Aufbereitung (geschickte Schritte zählen nicht).
- **② Netz** (`/app`): der Editor wie bisher; beim ersten Besuch (für alle) das Small CNN
  (MNIST), dessen Training eines der Beispiele ist.
- **③ Training** (Panel): die Einrichtung wie für Konten (Daten mit den mitgelieferten
  Datensätzen, passende vorgewählt; Einstellungen), ohne Prüfung des Servers, Kosten und
  Verbrauch; im Register „Ihre Daten“ ein Satz statt Upload. Darunter „So sieht ein fertiges
  Training aus“: die Kurven des Beispiels des Netzes (sonst des neuesten) mit „Ergebnisse
  ansehen“. Fester Fuß: „Noch kein Konto? Kostenlos registrieren“ und als Hauptaktion
  `[Anmelden, um zu trainieren]` (Anmelden, danach der Editor mit offenem Panel; das Netz bleibt
  als Arbeitsstand im Browser).
- **④ Ergebnisse:** `/runs` listet die Beispiele (Tabelle, Filter Datensatz, Art, Status,
  Vergleich wie für Konten; ohne Netz-, Tag-, Stern- und „Meine“-Filter, ohne „Vergleich
  teilen“; Spalten nur für die Seite), Hauptaktion `[Anmelden, um zu trainieren]`. `/runs/:id`
  eines Beispiels ist die Ergebnisseite (2.2) mit Notiz, Register und Kennzahlen; Aktionen:
  `[Anmelden, um vorherzusagen]` (Primär, zurück auf die Seite), ⋯ Skript (.py) und In den
  Editor laden (wie bei eigenen Trainings). Die Gewichte bleiben auf dem Server (Satz im Register „Dateien“), Erklärungen
  sind vorab berechnet (Bild-Beispiele, Wichtigkeit der Merkmale) und öffnen keine volle
  Erklärung. Angemeldete können ein Beispiel ebenso ansehen (etwa nach der Anmeldung von seiner
  Seite aus), dann mit `[In den Editor laden]` als Hauptaktion; in ihren Listen steht es nicht.
- **Leer:** ohne Beispiele auf dem Server sagen Daten und Ergebnisse das in einem `EmptyState`
  („Noch keine Beispiele“) mit Anmelden bzw. `[Anmelden, um zu trainieren]`.

---

## 2. Seitenvorlagen

Jede Seite nutzt eine von fünf Vorlagen. Gemeinsame Bausteine in `src/components/layout/`
(Konzept 5.2; alle zusammen zeigt in der Entwicklung die Seite `/__layout`):

- `PageShell` (`template`: `list`, `detail`, `settings`, `flow`): Breite der Vorlage
  (`PAGE_WIDTHS` in `theme.ts`, auch `theme.other.pageWidths`), Rand `--app-page-pad`, oben
  32 px (Telefon 20 px), unten 64 px; auf dem Telefon zusätzlich Platz für eine schwebende
  `ActionBar`. Der Editor und die Aufbereitung sind randlos und nutzen sie nicht.
- `PageHeader` (`title`, `sentence`, `primary`, `back`, `meta`, `status`): Zurück-Zeile, die
  eine `h1` der Seite in der Display-Schrift (30 px, Telefon 26), rechts daneben der Zustand,
  darunter Kennwerte und ein Satz, die Hauptaktion rechts unten (`md`); 24 px
  (`--app-header-gap`) zum Inhalt. Auf dem Telefon steht die Hauptaktion in einer schwebenden
  `ActionBar`.
- `SectionCard` (`title`, `description`, `action`, `footer`, `tone="danger"`, `order`): ein
  benannter Abschnitt (`section` mit `h2`, in einem anderen Abschnitt `h3`) als Karte; Kopf mit
  Titel (Inter 18/650), einem Satz und einer Aktion rechts (rutscht unter den Titel, wo beides
  nicht nebeneinander passt), optional ein Fuß auf leicht vertiefter Fläche.
- `EmptyState` (`title`, `text`, `action`, `secondary`, `art`, `order`, `withBorder`): siehe
  4.3.
- `ActionBar` (`primary`, `secondary`, `more`, `sticky`): Aktionen als Daten (`PageAction`:
  `label`, `icon`, `onClick` oder `to` bzw. `href`, `danger`, `expanded`/`controls`), damit
  dieselbe Aktion Button, Symbol-Button oder Eintrag im ⋯ sein kann. Desktop: Primär zuerst,
  Sekundär als `default`, ⋯ ganz rechts mit dem Rest (Löschen in Fehlerfarbe). Telefon: siehe
  1.2.

| Vorlage | Breite (`Container`) | Ränder Desktop / Telefon | Beispiele |
|---|---|---|---|
| Liste | `lg` (1140 px) | `xl` / `md` | Meine Netze, Trainings |
| Detail | `xl` (1320 px) | `xl` / `md` | Trainings-Ergebnis, Vergleich, geteiltes Netz |
| Editor | randlos | 0 | Netz-Editor, Daten-Aufbereitung |
| Ablauf (Wizard) | `sm` (720 px) im Panel/Modal | `lg` / `md` | Training starten, Daten importieren, Tarif wechseln |
| Einstellungen | `lg` mit Seitennavigation 220 px | `xl` / `md` | Profil, Tarif & Verbrauch, API & Agenten, Agenten-Aktivität |

### 2.1 Listenseite

Desktop:
```
┌ App-Shell ─────────────────────────────────────────────────────────────┐
│                                                                        │
│  Meine Netze                                          [+ Neues Netz]   │  PageHeader (h1 + 1 Primär)
│  Ihre gespeicherten Netze und die, die mit Ihnen geteilt sind.         │
│                                                                        │
│  [Meine 2] [Mit mir geteilt 0]     🔍 Suchen…     [Filter ▾] [Sort ▾]   │  Register + Werkzeuge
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

So umgesetzt (Atelier-Schritt 7, Migrationsschritt 6) für Meine Netze, Trainings und
Agenten-Aktivität:

- **Kopf**: `PageShell template="list"` und `PageHeader` mit einem Satz und der Hauptaktion; auf
  dem Telefon steht sie in der schwebenden `ActionBar`. Ist die Liste leer, trägt der
  Leerzustand die Hauptaktion, und der Kopf hat keine (genau ein gefüllter Button).
- **Werkzeugzeile**: Register (Meine · Mit mir geteilt) auf ihrer Linie, rechts die Suche (220 px,
  „/“ setzt den Fokus hinein) und die Reihenfolge (zuletzt geändert, zuletzt erstellt, Name) als
  ruhiger Button mit Menü; beides in der Adresse. Bei Trainings die Filterzeile mit Feldern `sm`
  über der Tabelle; Anzahl, „Spalten“ und „Vergleich teilen …“ stehen direkt über der Tabelle.
  Auf dem Telefon: Suche hinter einem Symbol bzw. als Feld, Filter und Reihenfolge in einem
  Sheet hinter einem Button, der die gesetzten Filter zählt.
- **Netz-Karte**: Vorschau (`NetworkPreview`: die Schichten als Plättchen mit der Farbe ihrer
  Kategorie, in Flussrichtung zeilenweise, höchstens 24), Name, Kennwerte („12 Schichten ·
  geteilt · geändert vor 2 Std.“; bei geteilten „von maria · …“ und die Rolle als Marke),
  rechts das beste Training als Zahl (Inter 600, 22 px), darunter der Name der Metrik
  („Testgenauigkeit“) und „bestes Training“, oder „noch nicht trainiert“. Die ganze Karte öffnet
  das Netz (der Button „Öffnen“ reicht über sie), ⋯ hat Teilen, Geteilte Daten, Trainings
  ansehen, Umbenennen, Duplizieren und Löschen bzw. Verlassen. Die letzte, gestrichelte Kachel
  öffnet einen Dialog mit den Beispielen.
- **Trainings-Tabelle** in einer Karte (Konzept 4.8). Auf dem Telefon gestapelte Zeilen:
  Auswahl, Name mit Marken (er öffnet die Ergebnisseite), Status-Zeichen und Wort, Datensatz
  und Start, rechts das Hauptergebnis mit dem Namen seiner Metrik darunter, ⋯ mit Ergebnisse
  öffnen, Versuchen, Tags und Notiz, Markieren. Jede Zeile führt zu `/runs/:id`, auf dem
  Desktop über das Symbol neben dem Namen, ebenso Links auf Trainings in der
  Agenten-Aktivität.
- **Agenten-Aktivität**: „Live“ als Kennwert-Zeile unter dem Titel; „Warten auf Ihre Freigabe“
  als `SectionCard`; je Tag eine Karte mit den Aktionen als Zeilen, Symbole ohne getönte
  Scheibe. Seit Schritt 8 ein Abschnitt der Einstellungen (`/settings/activity`, 2.5): „Live“ und
  die Filter stehen in seiner ersten Karte, die Tage darunter.
- Keine Treffer (Suche, Filter): ein ruhiger Satz mit einem Tertiär-Button zum Zurücksetzen,
  kein `EmptyState`.

### 2.2 Detailseite (Trainings-Ergebnis `/runs/:id`)

Desktop:
```
┌ App-Shell ──────────────────────────────────── ④ Ergebnisse aktiv ─────────┐
│ ‹ Alle Trainings von „Small CNN (MNIST)“                                    │  Brotkrumen / Zurück
│                                                                            │
│  Small CNN (MNIST) · Training 3                   ✓ Fertig  · vor 2 Std.   │
│  MNIST · 6 Epochen · 2 Min. 22 s · 4,8 CPU-Min.                            │
│  98,6 %                                                                    │  EINE Hauptkennzahl (Inter 600)
│  Testgenauigkeit      „2.958 von 3.000 Testbildern richtig erkannt.“        │  darunter der Name der Metrik
│                                                                            │
│  [▶ Vorhersagen]  [⤓ Gewichte (.pt)]  [Code (.py)]  [Ins Netz laden]   ⋯    │  ActionBar (1 Primär)
│ ─────────────────────────────────────────────────────────────────────────  │
│  Verlauf │ Bewertung │ Erklärung │ Dateien │ Protokoll                      │  Register (oder Sprungmarken)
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
│ 98,6 %                       │
│ Testgenauigkeit              │
│                              │
│ Verlauf│Bewertung│Erkl.│…  → │  scrollbares Register
│ ┌──────────────────────────┐ │
│ │  Kurve                   │ │
│ └──────────────────────────┘ │
├──────────────────────────────┤
│ [▶ Vorhersagen          ] ⤓  │  ActionBar: Primär + Download
├──────────────────────────────┤
│ Daten  Netz  Training ●Ergeb.│
└──────────────────────────────┘
```

So umgesetzt (`src/experiments/RunPage.tsx`, Atelier-Schritt 10; die Teile kommen aus
`training/RunView.tsx`, dieselben wie im Training-Panel):

- **Kopf:** Zurück-Zeile „‹ Alle Trainings von „Netz““ (`/runs?project=…`; ohne Netz „‹ Alle
  Trainings“), Titel = Name des Trainings (eine Nummer „Training 3“ gibt es nicht), rechts
  `StatusLabel` mit „vor 2 Std.“, darunter die Kennwerte wie im Panel: Daten · Epochen · Gerät ·
  gestartet · Kerne · Laufzeit · CPU-Min.
- **Hauptkennzahl** (fertig oder gestoppt): die Testkennzahl, sonst die Validierung, sonst
  (optimistisch) das Training; 72 px (Telefon 56 px) in Inter 600 mit Tabellenziffern (nicht in
  der Display-Schrift, Konzept 15.8), darunter der Name ihrer Metrik („Testgenauigkeit“,
  „IoU ohne Hintergrund (Test)“, „R² (Validierung)“; `experiments/headline.ts`), darunter ein Satz,
  wie sie gemessen wurde („2.958 von 3.000 Testbeispielen richtig erkannt.“; bei einer Suche
  „Versuch 3, der beste von 16.“). Rechts bis zu vier Nebenwerte als Zeile, jede Zahl (18/600)
  mit ihrem Namen darunter (auf dem Telefon zwei Spalten darunter), keine Kacheln. Läuft das Training, steht an ihrer Stelle der Fortschritt;
  gestoppt und fehlgeschlagen die Notiz dazu.
- **Aktionsleiste:** `[Vorhersagen]` `[Gewichte (.pt)]` (bzw. Modell .joblib/.zip) ⋯ mit Skript
  (.py), In den Editor laden, Löschen. Anders als oben: Code und Laden stehen im ⋯ (eine Zeile
  bleibt ruhig), Vergleichen und Teilen gehören zur Liste `/runs`, Hugging Face zum Abschnitt
  „Dateien“. Läuft es: keine Hauptaktion, nur `[Stoppen]` und ⋯ (die Leiste nimmt dafür eine
  fehlende Hauptaktion hin; auf dem Telefon füllt dann die erste Sekundär-Aktion die Leiste).
  Fehlgeschlagen (oder gestoppt ohne Gewichte): `[Erneut starten]` startet dasselbe Training noch
  einmal (Netz, Daten, Einstellungen, Suche; im Netz nur für Besitzer und Bearbeiter) und öffnet
  dessen Seite, `[Fehler ansehen]` springt zum Protokoll.
- **Vorhersagen** öffnet ein Panel rechts (480 px, Telefon Vollbild), Konzept 5.5.
- **Register** (`RegisterList`): Verlauf · Bewertung · Erklärung · Dateien³ · Protokoll, nur was
  das Training hat; ein klassisches Modell hat „Kennzahlen“ statt „Verlauf“. Verlauf = Kurven
  (2/3) neben der Karte „Kennzahlen“ (1/3, Werte zwischen Haarlinien, Notiz zu den behaltenen
  Gewichten), bei einer Suche die Versuche darüber. Dateien = die Downloads mit Namen und je
  einem Satz, „Auf Hugging Face veröffentlichen“ im Fuß, darunter „So verwenden Sie die
  Gewichte“ offen. Auf dem Telefon scrollt die Register-Zeile seitlich.
- **Fehler und Rechte:** eine unbekannte oder nicht geteilte ID zeigt `EmptyState` „Training
  nicht gefunden“ (die Server-Antwort 404 unterscheidet beides nicht); was keine ID sein kann,
  wird gar nicht erst gefragt. Was man tun darf, entscheiden die Rolle im Netz und der Server wie
  im Panel. Während es läuft, fragt die Seite jede Sekunde nach.
- Ensembles: Kopf, Hauptkennzahl und Aktionsleiste wie oben, darunter ihre Teile wie im Panel
  (Mitglieder, Vergleich, Bewertung), noch ohne Register.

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

- **Panels und Werkzeugleiste schweben** über der Arbeitsfläche (Konzept 6 und Abweichung 7 in
  Konzept 13): Die Fläche ist „vertieft“ mit Punktraster; Palette (230 px), Eigenschaften
  (330 px) und die Werkzeugleiste (52 px, eine Zeile) sind Karten mit Haarlinie, Radius 16 und
  Schatten 2, 10 px vom Rand (Telefon 6 px). Keine durchgehenden Trennlinien zwischen Fläche und
  Panels. Breiten und Verhalten bleiben; die Fläche verliert dafür rund 20 px je Seite. Versionen
  und Kommentare liegen auf breiten Bildschirmen genau über der Karte der Eigenschaften.
- Auf der Fläche: Knoten als Karten (Radius 14) mit „Brick“-Marke statt getöntem Kopf, die Form
  als Chip, Ports als Ringe; Verbindungen 1,75 px mit runden Ecken in `--bd-edge`. Zoom, „Wie die
  Daten fließen“ und Versionen/Kommentare sind „Inseln“ (erhöht, Haarlinie, Radius 12).
- Unter `lg` wird das rechte Panel zum Drawer rechts (Desktop) bzw. Bottom-Sheet (Telefon),
  unter `md` die Palette zum Drawer links.
- Die Panel-Tabs sind ein **Segment** (`SegmentedControl`: vertiefte Spur, erhöhter Daumen), kein
  Register: es sind Ansichten desselben Panels (heute Versionen · Kommentare). Register (4.7)
  bleiben den Abschnitten einer Seite (Konzept 4.3, Abweichung 2).
- Die Werkzeugleiste ist eine Container-Query-Komponente: wird sie zu schmal, werden zuerst
  „Code“, „Teilen“ und „.py exportieren“ zu Symbolen und dann ins ⋯ verschoben. „Trainieren“
  behält immer seinen Text. Der Netzname steht seit Atelier-Schritt 9 im Kopf (1.1); das ⋯ hält
  „Als JSON-Datei speichern“, „Layout aufräumen“ und, wo die Leiste schmal ist, „Speichern“
  (unter 52 rem Leiste), „Teilen“ und „.py exportieren“ (unter 36 rem); „Neues Netz“, „JSON-Datei
  öffnen“ und die Beispiele sind in den Umschalter gewandert, die Einführung in das „?“ des Kopfs.
  Bei 1280 px mit beiden Panels bleiben so „Teilen“ und „.py exportieren“ als Symbole in der
  Leiste; dafür fällt dort (unter 46 rem) die Größe neben „Gültig“ weg, die Zusammenfassung
  zeigt sie. Das Menü öffnet in der Leiste selbst (kein Portal), damit dieselben Container
  Queries über Leiste und Menü entscheiden. Aktionen außer „Trainieren“ sind Ghost-Buttons ohne
  Rahmen.
- Speichern: Status statt Button („Gespeichert“ / „Ungespeichert · Speichern“, ✅ seit
  Atelier-Schritt 9; Strg+S speichert wie bisher). Bei Live-Bearbeitung der Live-Status an
  derselben Stelle.
- Die Daten-Aufbereitung (`/data/:id`) nutzt dieselbe Vorlage: links Aufbereitungen, Bilder,
  Tabellen und „Ihre Datensätze“ (fertige Datensätze aus Aufbereitungen, hochgeladen oder von
  Agenten, auch mit Ihnen geteilte: ansehen, „Damit trainieren“ und Löschen im Menü der Zeile,
  nicht bearbeiten; nicht für Gäste),
  Mitte Schritte, rechts Tabelle/Analyse/Bereitschaft. Hauptaktion: `[▷ Mit diesen Daten
  trainieren]`.
- **Zeilen kennzeichnen** (Labeling-Schritt L2, Konzept 5.4): Die Ansicht „Daten“ hat über der
  Tabelle ein Segment „Alle Zeilen | Ohne Zielwert (N)“, sobald Zielwerte fehlen oder die
  Aufbereitung Kennzeichnungen übernimmt (eigene Aufbereitungen; nicht für Gäste und geteilte).
  „Ohne Zielwert“ zeigt links die Zeilen der **importierten Tabelle** (nicht die Stichprobe der
  Vorschau: Kennzeichnungen gehören zu Zeilen der Tabelle, nicht zu einem Stand der Schritte)
  mit dem Zielwert als „–“ bzw. gedämpftem Vorschlag „– ja? 81 %“, rechts (330 px; unter `lg`
  darunter) die gewählte Zeile als Formular: alle Zellen, der Vorschlag mit Quelle und
  „Übernehmen“, die Klassen als Chips (`radiogroup`, Ziffer, Farbfeld und Name) und „Neuer
  Wert“, bei Regression ein Zahlenfeld; darunter ‹ Zurück · Überspringen · Weiter › und die
  drei wichtigsten Kürzel. Eine Leiste oben: Zähler („27 von 30 bestätigt · 2 offen“), Filter
  (Offen, Vorschläge, Bestätigt, Übersprungen, Alle), Speicher-Status, Rückgängig/Wiederholen,
  Tastenkürzel. Beim ersten Mal ein Formular (Zielspalte oder neue Zielspalte mit „Klassen |
  Zahlen“, Spalte, die die Zeilen benennt) mit `[Kennzeichnen beginnen]` als Sekundär-Button:
  die Hauptaktion der Ansicht bleibt „Mit diesen Daten trainieren“. Die Bereitschaft zeigt bei
  fehlenden Zielwerten „Zeilen kennzeichnen“ neben „… Zeilen entfernen“.

#### Bilder kennzeichnen (`/data/labels/:id`, Labeling-Schritt L3)

Dieselbe Vorlage (Konzept 5.3): schwebende Karten auf der vertieften Fläche. Links (230 px)
Name und Zahl der Bilder, die Zähler je Zustand als Filter (Offen, Vorschläge, Bestätigt,
Übersprungen, Alle; ein Klick filtert), Reihenfolge („Unsichere zuerst“ · „Dateiname“) und das
Segment „Einzeln | Raster“. Mitte: Werkzeugleiste in einer Zeile (Zähler „0 von 3 bestätigt ·
1 Vorschlag · 2 offen“, Speicher-Status, Rückgängig/Wiederholen, Tastenkürzel, rechts ⋯ und
die Hauptaktion), darunter das Bild so groß wie möglich (Alternativtext: Dateiname), Dateiname
und Position, die Klassen als Chips mit Ziffer, ‹ Zurück · Überspringen · Weiter › und die drei
wichtigsten Kürzel. Rechts (330 px): Klassen mit Anzahl (bei Masken: wie viele Masken die Klasse
enthalten; anlegen, ⋯ umbenennen, zusammenlegen, entfernen, solange ungenutzt), der Vorschlag mit Quelle und „Übernehmen“, eingeklappt „Hinweise
zu den Klassen“. Raster: Vorschaubilder als Liste mit Mehrfachauswahl (Klick, Umschalt+Klick,
Pfeiltasten und Leertaste), darunter die Chips für die Auswahl. Unter `lg` wird das rechte Panel
zum Drawer (der Vorschlag steht dann unter dem Bild). Unter `sm` gilt die Telefon-Ansicht unten.

- Hauptaktion `[▷ Mit diesen Daten trainieren]`; solange es keine zwei Klassen gibt
  `[Klassen anlegen]` (springt zum Feld „Neue Klasse“), danach deaktiviert mit dem Grund
  darunter („Noch 3 je Klasse kennzeichnen“), bis jede gekennzeichnete Klasse 5 bestätigte Bilder
  hat. ⋯: Klassen bearbeiten, Bilder hinzufügen, Löschen … (Fehlerfarbe, mit Bestätigung).
- In der linken Spalte der Datenseite steht die Gruppe **Bilder** zwischen den Aufbereitungen und
  den importierten Tabellen, mit „+“ zum Hochladen (Modal mit Hinweis „Nur eigene Bilder.“).
- „Exportieren ▾“ (Sekundär: Kennzeichnungen als CSV, Bilder in Klassenordnern) steht links neben
  der Hauptaktion, „Kennzeichnungen importieren …“ im ⋯; auf dem Telefon beides im ⋯. In der Gruppe
  **Bilder** öffnet „+“ ein Menü: Bilder hochladen …, Übungsbestand anlegen.
- **Vorschläge** (L5, L6): „Vorschläge holen“ ist eine Sekundär-Aktion vor „Exportieren ▾“ (bis
  1408 px nur das Symbol mit dem Namen als Tooltip, damit die Leiste nicht umbricht; auf dem
  Telefon im ⋯); der Dialog nennt das Training, die Zahl der Einträge (vorbelegt mit der
  Tarifgrenze), die Rechenzeit und hat „Vorschläge holen“ als Hauptaktion des Dialogs. Solange
  der Auftrag wartet oder läuft, steht unter der Werkzeugleiste eine Zeile mit Lade-Zeichen,
  danach eine Notiz („41 Vorschläge aus „Training 3“.“) mit „Vorschläge zeigen“ (Filter
  Vorschläge, Reihenfolge „Unsichere zuerst“). Die Reihenfolge hat zusätzlich „Sichere zuerst“.
  Im rechten Panel unter den Klassen: „Vorschläge übernehmen“ (Klasse, ab … %, ein Sekundär-
  Button mit der Zahl) und der Schalter „Vorschläge ins Training“ (aus; mit Schwelle und der
  Zahl, die dazukäme). In der Tabelle, wo weniger Platz ist, stehen beide mit „Vorschläge holen“
  in „Vorschläge ▾“ (Popover) der Leiste, und „Export & Import ▾“ ist ein Menü; die Leiste zeigt
  erst den Stand, dann Filter, Speicherstand und Rückgängig, dann die Aktionen. Im Regel-Dialog
  stehen auf dem Telefon Wert und Vergleich unter Name und Spalte.
- **Mehr aus wenig** (Phase C): In der Bildansicht steht unter Reihenfolge und Ansicht im linken
  Panel „Gruppen“ (Zahl, „Gruppen bilden“ als Sekundär-Button) mit der Liste der Gruppen als
  Filter wie die Zustände; eine Gruppe öffnet das Raster. Darunter „Falsche Kennzeichnungen?“
  („Suchen“, danach der Schalter „… zweifelhafte Einträge zeigen“, der den Filter ersetzt) und
  „Kennzeichnungen ausbreiten“ (Verfahren Nachbarn/Self-Training, „Vorschlagen“). Die Reihenfolge bekommt „Gruppen im
  Wechsel“, sobald es Gruppen gibt. Über den Tabellenzeilen sammelt das Popover „Schneller
  kennzeichnen ▾“ dieselben Werkzeuge und „Regeln …“ (Modal: je Regel Name, Wert, Bedingungen
  wie *Zeilen filtern*, Treffer und Übereinstimmung; darunter Abdeckung und Widersprüche;
  Hauptaktion des Modals „… Kennzeichnungen vorschlagen“). Auf dem Telefon stehen
  die Werkzeuge der Tabelle im ⋯ („Schneller kennzeichnen“, ein Bottom-Sheet); für Bilder gibt es
  sie dort nicht.
- **Masken** (Phase D, 5.5): In einem Bestand für Masken ist die Einzelansicht der Editor: über
  dem Bild die Werkzeuge (Pinsel, Radierer, Füllen, Polygon als SegmentedControl mit Taste,
  Rückgängig), darunter Bild mit Maske, die Klassen als Chips („Malen mit Klasse“), Pinselgröße
  und Deckkraft, dann „Maske speichern“ (Sekundär; die Hauptaktion der Seite bleibt „Mit diesen
  Daten trainieren“) und bei Vorschlägen „Vorgeschlagene Maske übernehmen“. Phase E fügt das
  Werkzeug „Klick“ (K) hinzu, mit einer Hinweiszeile unter den Knöpfen. Unter dem Editor
  stehen ‹ Zurück · Überspringen · Weiter › wie bei Bildern; ist die Maske nicht gespeichert, fragt
  die Seite vorher nach. Im Raster öffnet ein Klick das Bild. Auf dem Telefon nur Ansehen und
  Übernehmen.
- **Gemeinsam kennzeichnen** (Phase E): „Gemeinsam kennzeichnen …“ im ⋯ (Tabellen: im Popover
  „Schneller kennzeichnen ▾“) öffnet ein Modal mit drei Abschnitten: Geteilt in (Projekt wählen,
  „Teilen“), Wer kennzeichnet (Tabelle Person · Zugeteilt · Erledigt; „Zuteilen“), Übereinstimmung
  (Anteil, Cohens κ, je Paar, Uneinigkeiten). Im linken Panel der Bildansicht, sobald geteilt:
  Schalter „Mir zugeteilt“ und „Zweite Meinung“ (zeigt die Kennzeichnung nicht). In der Tabelle
  stehen beide Schalter im Popover „Schneller kennzeichnen ▾“; bei „Zweite Meinung“ zeigen weder
  die Zeilenliste noch das Formular den Wert, und „Neuer Wert“ fehlt. „Vorschläge holen“ sehen nur
  Besitzer. Auf dem Telefon öffnet das Modal aus dem ⋯; die Schalter stehen im
  Sheet „Ansicht“. Im Dialog „Geteilte Daten“ eines Netzes stehen geteilte Bestände als eigene
  Gruppe „Bestände zum Kennzeichnen“; ihr Besitzer und der Besitzer des Netzes nehmen sie dort
  heraus (geteilt werden sie beim Kennzeichnen).
- **Telefon** (unter `sm`): Kennzeichnen mit dem Daumen. Die Ansicht scrollt nicht; was man je
  Eintrag braucht, liegt in einem Dock am unteren Rand, immer an derselben Stelle:

```
┌──────────────────────────────┐
│ ▣  Small CNN ▾        ?  (A) │
├──────────────────────────────┤
│ Tomatenblätter             ⋯ │  Name; darunter Stand und was zum Training fehlt
│ 10 von 36 · Noch 2 je Klasse │  ([▷ Trainieren] steht hier, sobald nichts mehr fehlt)
│━━━━━━━───────────────────────│  Fortschritt, 3 px
│ Offen ▾   1 von 16 · IMG_1 ⊞ │  Filter und Ansicht (Sheet) · Position · Raster
│ ┌──────────────────────────┐ │
│ │           Bild           │ │  der ganze Rest; wischen: weiter / zurück
│ └──────────────────────────┘ │
├──────────────────────────────┤
│ gesund · 62 %   [Übernehmen] │  nur mit Vorschlag
│ [ ■ gesund   ] [ ■ Mehltau ] │  Klassen, 48 px, in gleich breiten Spalten
│ [‹] [↶]  Überspringen    [›] │  44 px
├──────────────────────────────┤
│ Daten  Netz  Training  Ergeb.│
└──────────────────────────────┘
```

  - **Dock** (`PhoneParts.tsx`): Klassen in zwei Spalten, bei kurzen Namen drei bis fünf, ohne
    Ziffern; mehr als drei Zeilen werden zu zwei, die seitlich scrollen, und eine Lupe öffnet alle
    Klassen mit Suche. Ohne zwei Klassen steht hier `[Klassen anlegen]`.
  - **Abweichung von der `ActionBar`:** Die Hauptaktion steht oben neben ⋯ statt in der schwebenden
    Leiste. Beim Kennzeichnen ist sie die längste Zeit gesperrt und lag über den Klassen; solange
    etwas fehlt, steht der Grund in der Kopfzeile statt eines gesperrten Buttons.
  - **Raster:** drei Spalten; antippen wählt aus, dann erscheinen die Klassen im Dock.
  - **Masken:** ansehen, Deckkraft, Farben mit Namen, „Vorgeschlagene Maske übernehmen“ im Dock.
  - **Tabellenzeilen:** Über der Tabelle steht `[Zeilen kennzeichnen (112)]`. Es öffnet Vollbild (✕
    schließt) mit einer Zeile nach der anderen: alle Spalten untereinander, lange Texte ganz, dazu
    dasselbe Dock. „+“ nimmt einen neuen Wert auf, Zahlen haben den Button „Setzen“ (Zahlentastaturen
    haben kein Enter). Die Liste der Zeilen liegt mit dem Filter im Sheet, Vorschläge, Werkzeuge,
    CSV und Import im ⋯.
- **Große Uploads** (Startfreigabe): Ein Upload von Bildern arbeitet höchstens zwei Minuten; was
  danach übrig ist, sagt eine gelbe Notiz („1.600 Bilder sind noch nicht hinzugefügt …“), die
  stehen bleibt, bis man sie schließt: dieselbe Datei noch einmal hochladen fügt den Rest hinzu.
- **Ergebnisseite** (2.2): „Offene Daten vorschlagen“ ist eine weitere Sekundär-Aktion neben
  „Gewichte“, nur wenn das Training aus einem Bestand mit offenen Einträgen gelernt hat; sie
  öffnet den Bestand mit dem Dialog und diesem Training. Die Hauptaktion bleibt „Vorhersagen“.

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

✅ Umgesetzt (Atelier-Schritt 16, Migrationsschritt 12):

- **Auto-Layout** (`builder/phoneLayout.ts`): unter `sm` stehen die Schichten in der Reihenfolge,
  in der die Daten fließen (eine Kette bleibt zusammen, sonst die Reihenfolge des Netzes),
  12 px vom Rand, 16 px Abstand, so breit wie die Fläche. Die Positionen gelten nur fürs Zeigen:
  das Netz behält das Layout breiter Bildschirme, und das wird gespeichert.
- **Knoten** (`VerticalLayerNode`): die Form als Chip rechts im Kopf, die Parameter rechts neben
  der Zusammenfassung, nichts unter 12 px. Eingänge oben, Ausgang unten; die Ports erscheinen
  am gewählten Knoten, beim Hover und während eine Verbindung gezogen wird (sonst ist die Linie
  zwischen zwei Schichten die Verbindung).
- **Verbindungen** (`PhoneEdge`): zur nächsten Schicht eine kurze Linie ohne Pfeil; jede andere
  (Skip-Verbindung, zweiter Eingang eines Merge, Zweige) als Klammer in einer Spur rechts, aus
  der rechten Seite der Quelle in die rechte Seite des Ziels, mit Pfeil. Überlappende Klammern
  bekommen eigene Spuren (die inneren näher an den Knoten, höchstens fünf); die Knoten werden
  dafür schmaler.
- **Fläche**: scrollt senkrecht, Zoom mindestens 100 % (Zusammenziehen vergrößert nur); keine
  Zoom-Insel, keine Minimap. Eine neue Schicht und ein Schritt der Tour werden ins Bild gescrollt.
- **Aktionsleiste** unter der Fläche, über der unteren Navigation (`PhoneActionBar`): `[+]`
  „Schicht hinzufügen“ und `[⚙]` „Eigenschaften anzeigen“ als Symbol-Buttons, „Trainieren“ füllt
  den Rest. Wer nur ansehen darf, hat dort nur „Eigenschaften“.
- **Bottom-Sheets** für Palette (80 % hoch; Antippen fügt die Schicht hinter der gewählten an)
  und Eigenschaften (so hoch wie der Inhalt, höchstens 85 %), mit Griff 36 × 4 px.
- **Werkzeugleiste**: Status, ⋯ und `.py exportieren` als Symbol; Schichten- und
  Eigenschaften-Button sind in die Aktionsleiste gewandert.

Abweichungen: `.py exportieren` bleibt als Symbol in der Leiste statt im ⋯ (die Einführung zeigt
dort auf „Code“). Die Aktionsleiste ist ein Teil der Editor-Seite (ein Element unter der Fläche
im Aussehen der schwebenden `ActionBar`), damit die Fläche über ihr endet und nichts verdeckt.
Klammern für Verbindungen, die Schichten überspringen, zeigt das Bild oben nicht.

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

**Umgesetzt (Atelier-Schritt 13, `training/SetupView.tsx`, `SetupSteps.tsx`):**

- Kopf des Panels: „Training“ (meta) über dem Namen des Netzes (Display 22); darunter die
  Register „Neues Training · Trainings“, dann der Stepper: drei Schritte mit den Zeichen der
  Schritt-Leiste (Zahl im Ring offen, gefüllter Punkt hier, Haken erledigt), dazwischen
  Haarlinien, die sich in Erfolg füllen. Die Schritte sind Buttons (`nav` „Schritte der
  Einrichtung“, `aria-current="step"`): zurück immer, vorwärts, sobald die Schritte davor
  vollständig sind. Auf schmalen Panels nur das Zeichen der anderen Schritte und „Schritt 1 von
  3“. Beim Wechsel bekommt die Frage des Schritts (`h3`) den Fokus.
- ① **Daten** „Womit soll das Netz lernen?“: drei Auswahl-Karten (Mitgelieferte Datensätze mit
  der Wahl und „passt zu Ihrem Netz (1×28×28)“ in Erfolg, Ihre Datensätze, Zufällige
  Testdaten), darunter das Prüfergebnis als Notiz, dann die mitgelieferten Datensätze als
  ruhige Liste (Name, rechts „10 Klassen · 28×28“ bzw. „passt nicht: 3×32×32“) bzw. die
  eigenen Datensätze mit Hochladen. Probleme des Netzes und ein laufendes Training stehen
  darüber. „Weiter“ erst, wenn Netz und Daten passen.
- ② **Einstellungen** „Wie lange und wie schnell?“: Epochen, Lernrate, Batchgröße in einer
  Reihe (klassisches Modell: Zeilen und Seed, „Wie soll das Modell angepasst werden?“), darunter
  die Zeilen „Erweiterte Einstellungen“ (Optimierer, Weight Decay, Loss, Lernratenverlauf, Early
  Stopping, Aufteilung, Gerät, Zeilen, Seed; bei Bildern „Trainingsbilder verändern“ als Chips
  zum An- und Abwählen, anfangs keiner gewählt) und „Suche“, rechts die aktuelle Wahl („Adam ·
  Kreuzentropie · Early Stopping nach 3“, „aus“, „an · 10 Versuche“); mit einem Fehler darin
  öffnen sie sich und nennen die Zahl („1 Problem“). Aufklappen ohne Höhen-Animation, der
  Inhalt blendet ein. Ausgeblendet statt deaktiviert: die Felder der Aufteilung, wenn sie aus
  dem Datensatz kommt („Aufteilung aus dem Daten-Tab: 840 / 180 / 180 Zeilen …“), der Schalter
  der Testmenge bei mitgelieferten Datensätzen (ein Satz zu den offiziellen Testbildern), alle
  Trainingseinstellungen bei eingefrorenen Merkmalen (ein Satz).
- ③ **Prüfen & starten** „Alles bereit“: Definitionsliste Netz (Name · Parameter), Daten
  (Zusammenfassung der Prüfung), Einstellungen („10 Epochen · Lernrate 0,001 · Batch 64 ·
  Adam“), Suche; der Name des Trainings (freiwillig), die ausführliche Schätzung, Warteschlange,
  Verbrauch des Monats, Fehler des Starts und die Notiz „Sie können das Fenster schließen …“.
- **Fuß** (klebt unten im Panel): links die Kosten kurz („≈ 0,5 CPU-Min. · noch 50 CPU-Min.
  diesen Monat“; abgelehnt: „Nicht genug Rechenzeit“ in Fehlerfarbe), rechts „Zurück“ (Ghost),
  in Schritt 1 „Direkt starten“ (Tertiär, nur wenn der Start möglich ist) und die Hauptaktion
  „Weiter ›“ bzw. „▷ Training starten“ / „Suche starten“.
- Gäste (1.5): dieselben Schritte ohne Prüfung und Kosten; links „Noch kein Konto? Kostenlos
  registrieren“, rechts „Weiter“ als Sekundär-Button und in jedem Schritt die Hauptaktion
  „Anmelden, um zu trainieren“; „So sieht ein fertiges Training aus“ in Schritt 1.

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

Umgesetzt (Umsetzungsplan-Schritt 8, `src/settings/`): Die Navigation ist gruppiert („Konto“:
Profil, Sicherheit, Tarif & Verbrauch; „Agenten“: API & Agenten, Aktivität; nach einer Linie
Ihre Daten und Konto löschen in Fehlerfarbe), jeder Eintrag ein Link mit `aria-current`. Die
erste Karte eines Abschnitts trägt seinen Namen, seinen Satz und seine eine Hauptaktion im Kopf
(`LeadCard`); auf dem Telefon stehen diese im Seitenkopf bzw. in der schwebenden Aktionsleiste,
und die Karte hat keinen Kopf. Hauptaktionen: Tarif & Verbrauch „Tarife vergleichen“ (wo Tarife
verkauft werden), API & Agenten „Token erstellen“, Aktivität „Einen Assistenten verbinden“, Ihre
Daten „Meine Daten herunterladen“; Profil und Sicherheit haben nur die Speichern-Buttons ihrer
Formulare, Konto löschen den roten Umriss-Button der Gefahrenzone. Sprache und Design stehen im
Profil („Sprache und Design“).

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
| Daten (Kennzeichnen, Bilder) | Mit diesen Daten trainieren | Vorschläge holen, Exportieren, ⋯ (Klassen bearbeiten, Bilder hinzufügen, Löschen) | „Klassen anlegen“, solange es keine zwei Klassen gibt; danach deaktiviert mit Grund („Noch 3 je Klasse kennzeichnen“) |
| Daten (Aufbereitung, Zeilen kennzeichnen) | Mit diesen Daten trainieren (wie heute) | – | wie heute; „Zeilen kennzeichnen“ steht in der Bereitschaft |
| Netz (Editor) | Trainieren | Code, Teilen, ⋯ | Bei Problemen: „1 Problem ansehen“ (rot umrandet, nicht gefüllt); Trainieren bleibt sichtbar, ist aber deaktiviert, mit Grund im Tooltip |
| Training (Einrichten) | Training starten (bzw. Weiter) | Abbrechen | Bei Limit: „Tarife vergleichen“ wird Hauptaktion (LimitNotice) |
| Training (läuft) | Ergebnisse ansehen | Stoppen (Tertiär, mit Bestätigung) | – |
| Ergebnisse (Training) | Vorhersagen | Gewichte, ⋯ (Skript, In den Editor laden, Löschen) | Training fehlgeschlagen: „Erneut starten“ + „Fehler ansehen“; läuft noch: keine, „Stoppen“ |
| Trainings (Liste) | Training starten (öffnet das Trainings-Panel im Editor) | Vergleich teilen (ab 1 gewählt), Spalten | Leer: „Netz öffnen und trainieren“ im Leerzustand, Kopf ohne |
| Meine Netze | Neues Netz | Aus einem Beispiel beginnen (gestrichelte Kachel) | Leer: „Aus einem Beispiel beginnen“ im Leerzustand, „Neues Netz“ sekundär daneben |
| Agenten-Aktivität | Einen Assistenten verbinden | – | Leer: dieselbe im Leerzustand; warten Freigaben, hat der Kopf keine |
| Einstellungen | je Abschnitt eine | – | – |

Gäste (1.5): Daten, Training (Einrichten) und die Trainings-Liste haben `Anmelden, um zu
trainieren`, die Ergebnisseite eines Beispiels `Anmelden, um vorherzusagen`; der Editor bleibt
bei „Trainieren“ (es öffnet das Panel).

Die Schritt-Leiste zeigt Fortschritt und Blockaden: ② rot mit „1“, wenn das Netz Fehler hat; ③
mit Spinner und „Epoche 4/30“, solange ein Training läuft, auf jeder Seite der App.

---

## 4. Komponentenregeln

### 4.1 Buttons
- **Primär** (`variant="filled"`, Farbe `brick`): genau einer pro Ansicht bzw. pro Dialog. Immer
  mit Text, Verb zuerst („Training starten“, nicht „Start“). Der Kopf zählt mit: „Registrieren“
  der Gäste ist Sekundär.
- **Sekundär** (`variant="default"`): weitere Aktionen in Kopf- und Aktionsleisten.
- **Tertiär** (`variant="subtle"`): Links-artige Aktionen in Karten und Tabellen („Alle
  anzeigen“, „Zurücksetzen“).
- **Destruktiv**: im ⋯-Menü (in der Textfarbe der Fehler: `className="bd-menu-danger"`, nicht
  Mantines `color="red"` mit 3,3:1 auf Weiß) oder in einer eigenen Gefahrenzone
  (Einstellungen › Konto löschen). Der eigentliche Löschen-Button sitzt im
  Bestätigungsdialog (`color="red"`, filled) und nennt das Objekt („‚Training 3‘ löschen“). Nie neben
  Download-Buttons.
- **`light`-Variante** nur für Auswahl-Chips und Filter, nicht für Aktionen. Seit Schritt 12
  des Umsetzungsplans gibt es keinen `light`-Button für eine Aktion mehr: Fehler-Notizen haben
  „Erneut versuchen“ als Sekundär-Button, „Schritt hinzufügen“ im Kopf der Liste ist Tertiär,
  Entfernen-Aktionen der Datenanalyse sind Tertiär in Fehlerfarbe.
- **Listen von Entscheidungen** (Freigaben): je Eintrag „Ablehnen …“ und „Freigeben“ als
  Sekundär-Buttons, „Freigeben“ mit grünem Haken; keine gefüllten Buttons je Zeile.
- **Größen**: `md` in Seitenköpfen, Werkzeug- und Aktionsleisten, `sm` in Karten, Formularen und
  Dialogen, `compact-sm` nur in Tabellenzeilen. `xs`/`compact-xs` entfallen.
  ✅ Umgesetzt (nach der Durchsicht): kein Button hat mehr `xs` oder `compact-xs`. Aus `xs`
  wurde `sm` (Kommentare, Teilen, Versionen, Budget, Konto, Tour …). Abweichung: aus
  `compact-xs` wurde `compact-sm`, nicht `sm`, auch außerhalb von Tabellenzeilen, nämlich
  überall, wo ein kleiner Button in einer Zeile mit Text steht: „Erneut versuchen“ in
  Fehler-Notizen, „Alle anzeigen“ und „Zurücksetzen“ unter Listen, die Zeilen der
  Datenanalyse, die Felder eines Aufbereitungs-Schritts, Budget und Freigabe-Regel neben ihrem
  Satz, „Vergleichen“ im Verlauf. Ein `sm`-Button (36 px) würde diese Zeilen aufreißen.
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
- **Leer**: `EmptyState` mit einer feinen Strichzeichnung (zwei Bricks, der zweite gestrichelt
  mit „+“ in Akzent-Text, Strich 1,25 px in der Feldlinie, `aria-hidden`; keine getönte
  Kachel), Titel in der Display-Schrift (22 px; `h2` unter dem Seitentitel, `h3` in einem
  Abschnitt), ein Satz, eine Hauptaktion, optional ein Tertiär-Link „Wie geht das?“
  (Anleitung). Immer zum nächsten Schritt im Ablauf. Für eine ganze Liste, die nicht geladen
  werden konnte, `art="error"`: das Zeichen „!“ (26 px), Titel 18 px, „Erneut versuchen“ als
  Sekundär-Button. Steht der Leerzustand für die ganze Seite, trägt er ihre Hauptaktion, und
  der `PageHeader` zeigt dann keine.
- **Laden**: Skelette für Listen, Karten und Tabellen (`CardSkeletons`, `RowSkeletons` in
  `components/layout`; erscheinen nach 150 ms, für Screenreader ein Satz „Lade …“). Ein Loader
  im Button bei Aktionen. Ein ganzseitiger Loader nur unter 1 s, danach mit Text („Lade
  Trainings …“).
- **Fehler**: eine **Notiz** (4.7) inline, wo der Fehler entstand (`Alert color="red"`, das Theme
  macht sie zur Notiz): Leitwort („Keine Antwort.“), Klartext („Der Server hat nicht
  geantwortet.“), eine Aktion als Sekundär-Button („Erneut versuchen“), technische Details
  eingeklappt („Details: HTTP 500 …“). Rot nur bei echten Fehlern. Eine gemeinsame Funktion
  `friendlyError()` bildet API-Fehler auf Texte ab.
- **Feldfehler**: am Feld (`error`-Prop), nicht als Notification.

### 4.4 Benachrichtigungen
- **Toast** (Mantine Notifications) nur für Ergebnisse im Hintergrund: „Gespeichert“, „Training
  fertig – Ergebnisse ansehen“ (mit Link), „Link kopiert“. Schließt nach 4 s, Fehler bleiben
  stehen.
- Ort: Desktop unten rechts (so verdecken sie weder Kopf noch Werkzeugleiste mit „Trainieren“), Telefon unten über der Navigation.
- Keine Toasts für Fehler, die eine Entscheidung brauchen, die gehören inline.
- Laufende Trainings zeigt die Schritt-Leiste dauerhaft, kein Toast.
- Aussehen (Konzept 4.6): ein kleines Blatt, erhöht, Haarlinie, Radius 10, Schatten 3; statt
  Mantines farbigem Balken das Zeichen des Zustands (4.7) ohne Kreisfläche, aus der Farbe der
  Benachrichtigung (grün fertig, rot fehlgeschlagen, gelb/orange Warnung, grau gestoppt, sonst
  Hinweis); Titel 600, Text in Text 2; die Aktion als unterstrichener Link.

### 4.5 Tabellen oder Karten
- **Tabelle**: gleichartige Zeilen mit drei oder mehr vergleichbaren Werten (Trainings, Tokens,
  Aktivität, Klassen-Metriken). Sortierbar, erste Spalte Name, letzte Spalte ⋯.
- **Karten**: Objekte mit Vorschau oder wenigen Kennwerten (Netze, Datensätze, Tarife).
- **Telefon**: Tabellen werden gestapelte Zeilen (Titel, zwei Kennwerte, Status, ⋯). Breite
  Daten-Tabellen (Aufbereitung) dürfen seitlich scrollen, mit fester erster Spalte. Umgesetzt
  für Trainings und den geteilten Vergleich (`RunsTable stacked`; ⋯ nur, wenn etwas darin
  steht); die drei Ansichten des Vergleichs stehen auf dem Telefon untereinander.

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

### 4.7 Status, Marken, Register, Notizen

Typografie statt Behälter (Konzept 4.3–4.6, Abweichungen 1–3; Bild `11b`). Farbe steckt nur im
Zeichen und bleibt echtem Zustand vorbehalten.

**Status** (`StatusLabel`, `components/status`): ein Ring-Zeichen (16 px, Strich 1,25 px,
`StatusGlyph`, `aria-hidden`) und ein **Wort** (12,5 px, 550, Textfarbe). Keine Pille, keine
Fläche. Das Wort ist immer da, die Formen unterscheiden sich auch ohne Farbe (WCAG 1.4.1).

| Status | Zeichen | Farbe des Zeichens | Wort |
|---|---|---|---|
| Wartet | gepunkteter Ring mit Uhrzeigern | gedämpft | Textfarbe |
| Läuft | Ring mit Fortschrittsbogen (Anteil der Epochen), ohne Fortschritt dreht er sich | Akzent-Text | Textfarbe, dahinter „Epoche 4/30“ gedämpft |
| Fertig / Gültig / Bereit | Ring mit Haken | Erfolg | Textfarbe |
| Fehlgeschlagen / Problem | Ring mit Ausrufezeichen | Fehler | **Fehler** |
| Gestoppt | Ring mit Quadrat | gedämpft | Textfarbe |
| Hinweis | Ring mit „i“ | Text 2 | – |
| Warnung | Dreieck mit Ausrufezeichen | Warnung | – |

Trainings (Liste, Panel, Tabelle, Ergebnis), die Werkzeugleiste („Gültig · 421,6 Tsd.
Parameter“ als Button), die Schritte der Aufbereitung („OK“), Live-Bearbeitung, Konto
(„Bestätigt“, Zwei-Faktor), Freigaben und Agenten-Aktivität nutzen es; „Trainieren“ trägt den
Fortschrittsring im Button.

**Kennwerte** („12 Schichten · geteilt“) sind eine Textzeile in „meta“, getrennt mit „ · “.
**Marke** (`Badge`, Theme-Standard `variant="outline"`, `color="gray"`, `radius="xs"`): 20 px,
Radius 6, 1 px Kontur innen, keine Fläche, 11,5 px in Text 2; nur wo ein Umriss etwas leistet
(Rolle, Tarif, Label, Filter, Prüfung); `size="lg"` (26 px, Radius 8) für Filter. Zähler als Zahl
in Akzent-Text („2 warten“), keine Pille. Train/Val/Test in der Datentabelle: Versalien ohne
Fläche, „Train“ gedämpft, „Val“ orange, „Test“ lila.

**Register** (`Tabs`, Theme-Standard): die Abschnitte einer Seite oder eines Dialogs als ruhiger
Text an einer Linie (1 px Kontur **über** der Reihe), Einträge 14/500 gedämpft, Abstand 26 px,
aktiv in Textfarbe mit einem 2-px-Strich in Tinte auf der Linie, so breit wie das Wort; keine
Symbole; Zähler als kleine Hochzahl (11/500, gedämpft; Probleme in Fehlerfarbe). Tastatur wie
Mantine (Pfeile). **Segment** (`SegmentedControl`): Ansichten innerhalb eines Panels oder
Abschnitts (Versionen · Kommentare, Kurven · Einstellungen · Parallele Koordinaten, die
MCP-Clients).

**Notiz** (`Alert`, Theme-Standard): eine Randbemerkung zwischen zwei Haarlinien (oben Kontur,
unten Haarlinie), keine Fläche, kein Kasten. Zeichen (`icon={<StatusGlyph …/>}`) · Leitwort
(`title`) in der Display-Schrift 15,5 px · ein Satz in Text 2 (13,5 px) · höchstens eine Aktion:
unterstrichener Link, bei Fehlern ein Sekundär-Button. Fehler (`color="red"`): obere Linie und
Leitwort in Fehlerfarbe, `role="alert"` bleibt. Wo kein `title` gesetzt ist, steht der Satz ohne
Leitwort; neue Notizen bekommen eines („Bereit.“, „Fertig.“, „Anderes Netz.“).

---

## 5. Tokens (Mantine-Theme)

Mantine-Standardwerte bleiben die Grundlage. Neu sind die **Verwendungsregeln** und die
Theme-Einträge in `src/theme.ts`; die Werte kommen aus dem Design-Konzept (Abschnitt 3).

### 5.1 Abstände (`theme.spacing`, Mantine-Standard)

| Token | px | Verwendung |
|---|---|---|
| `xs` | 10 | Abstand Symbol ↔ Text, eng gruppierte Chips |
| `sm` | 12 | Felder in einem Formular, Zeilen einer Liste |
| `md` | 16 | Innenabstand von Karten, Seitenrand Telefon, Abstand zwischen Karten |
| `lg` | 20 | Abstand zwischen Formular-Gruppen, Innenabstand Drawer |
| `xl` | 32 | Abstand zwischen Seitenabschnitten, Seitenrand Desktop |

Neu: `--app-toolbar-h` (52 px, die schwebende Leiste des Konzepts) und `--app-header-h`
(56 px) in `cssVariablesResolver`; in `global.css` (weil sie sich mit dem Breakpoint ändern)
`--app-page-pad` (md, ab `sm` xl), `--app-section-gap` (xl), `--app-header-gap` (24 px),
`--app-float` (6 px, ab `sm` 10 px: Abstand schwebender Panels und Leisten zum Rand, auch im
Editor) und `--app-action-bar-h` (56 px, die schwebende Aktionsleiste auf dem Telefon). Die
untere Navigation (Schritt 9) kann ihre Höhe als `--app-bottom-nav-h` setzen; Aktionsleiste
und `PageShell` rechnen sie schon ein. Feste px-Werte in `*.module.css` (heute 397) schrittweise durch
`var(--mantine-spacing-*)` ersetzen.

### 5.2 Schrift (`theme.fontFamily`, `theme.headings`)

Drei selbst gehostete Schriften (`src/fonts/`, Konzept 3.3 und 10): **Inter** für alles, was man
liest und bedient; **Fraunces** (Display-Schrift, ein Schnitt mit Gewicht 500, Token
`--bd-font-display`) nur für Seitentitel, Dialog- und Leerzustand-Titel und das Leitwort einer
Notiz; **JetBrains Mono** für Formen und Code. Ergebniszahlen (Hauptkennzahl, bestes Training,
Ergebnis in Listen und im Panel) stehen in **Inter 600** mit Tabellenziffern, große mit leicht
negativer Laufweite, und unter jeder Zahl steht der Name ihrer Metrik in kleiner, gedämpfter
Schrift (Konzept 15.8).

| Rolle | Element | Mantine | px |
|---|---|---|---|
| Seitentitel | `Title order={1}`, Display-Schrift (`global.css`) | `h1` | 30 (Telefon 26) |
| Dialog-, Leerzustand-Titel | Display-Schrift (`Modal` über das Theme, `EmptyState`) | `h2` | 22 |
| Abschnitt | `Title order={2} size="h4"` | `h4` | 18 |
| Karten-/Paneltitel | `Title order={3} size="h5"` | `h5` | 15 |
| Hauptkennzahl | Inter 600, Tabellenziffern, −0,035em; `theme.other.kpiSize` (Ergebnisseite `kpiSizeHero`), darunter der Name der Metrik (16/550, Text 2) | – | 48 (72, Telefon 56) |
| Ergebniszahl in Karte und Liste | Inter 600, Tabellenziffern (Netz-Karte 22, Zeile 15–17), darunter der Name der Metrik (`xs`, Text 2) | – | 15–22 |
| Fließtext App | `Text size="sm"` | `sm` | 14 |
| Fließtext Lesen (Anleitung, Einstellungen-Erklärung) | `Text size="md"` | `md` | 16 |
| Metadaten, Legenden | `Text size="xs" c="dimmed"` | `xs` | 12 |
| Code, Formen | `ff="monospace"` `size="xs"` bis `sm` | – | 12–14 |

Regel: `xs` nur für Metadaten unter einem Wert, nicht für Erklärsätze. Ab Ebene 4 keine
Überschrift, sondern fetter Text. Überschriften in Inter haben das Gewicht 650 (`h5`, `h6`: 600).

Seitentitel: `PageHeader` (Schritt 5) setzt seine `h1` selbst in die Display-Schrift; die Seiten
ohne ihn (Preise, geteilter Vergleich, geteiltes Netz, Anmelden und Registrieren, fehlende
Adresse) haben `Title order={1}`, das `global.css` in die Display-Schrift setzt. Die vorläufige
Regel, die bis Umsetzungsplan-Schritt 8 auch `h2` in die Display-Schrift und auf 30 px setzte,
ist weg: `h2` (`Title order={2}`) ist Inter 650 mit 22 px (Konzept 3.9). `SectionCard` und
`EmptyState` setzen ihre Überschriften (`h2`/`h3`) selbst. Zahlen des Verbrauchs (Einstellungen
› Tarif & Verbrauch) stehen wie Ergebniszahlen in Inter 600 mit Tabellenziffern (32 px,
Telefon 28), nicht in der Display-Schrift (Konzept 5.7 nannte sie; Entscheidung 15.8).

### 5.3 Farben und Rollen

Warmes Papier statt Weiß, Tinte statt Schwarz, ein blauschwarzes Dunkel statt neutralem Grau
(Konzept 3.1, 3.2). Zwei eigene Skalen ersetzen Mantines `gray` („Stein“) und `dark` („Tinte“), so
bekommen alle Komponenten die neuen Töne. Die Rollen sind CSS-Variablen `--bd-*`
(`cssVariablesResolver` in `src/theme.ts`).

| Rolle | Hell | Dunkel | Mantine / CSS |
|---|---|---|---|
| Seite | `#faf8f4` | `#111119` | `--bd-bg` (`body`) |
| Fläche: Karten, Kopf, Panels | `#ffffff` | `#191923` | `--bd-surface` = `--mantine-color-body` |
| Erhöht: Menüs, Dialoge, Felder (dunkel) | `#ffffff` | `#20202d` | `--bd-raised` |
| Vertieft: Arbeitsfläche, Code, Spuren | `#f3f0e9` | `#0c0c13` | `--bd-sunk` |
| Hover | `#f5f2ec` | `#272735` | `--bd-hover`, `--mantine-color-default-hover` |
| Haarlinie (dekorativ) | `#e9e5dc` | `#313143` | `--bd-line` (`gray-3` / `dark-4`) |
| Kontur: Sekundär-Buttons | `#d5d0c4` | `#3b3b4e` | `--bd-line-strong`, `--mantine-color-default-border` |
| Feldlinie (≥ 3:1) | `#8f8a80` | `#77758f` | `--bd-line-field`: Felder, Checkbox, Radio |
| Text / Text 2 / gedämpft | `#1c1b2e` / `#45435a` / `#64617a` | `#eeedf6` / `#c9c7d9` / `#a19fb5` | `--mantine-color-text` / `--bd-text-2` / `--mantine-color-dimmed` |
| Primär / Akzent | `brick-6` #3d36db | `brick-5` #4a42dc | `primaryShade: { light: 6, dark: 5 }` |
| Akzent-Text, Links | `brick-7` #2f29c2 | `ANCHOR_DARK` #a9a4f7 | `--mantine-color-anchor` |
| Akzent hell: Auswahl | `#eeedff` | `#23223f` | `--bd-accent-soft`, `brick-light` |
| Erfolg | `LIGHT_INK.green` #237133 | `DARK_INK.green` #5fcf95 | Status „Fertig“, „Bereit“ |
| Warnung | `LIGHT_INK.yellow` #a15300 | `DARK_INK.yellow` #f0b95a | Limits nahe |
| Fehler / Gefahr | `red` (`red-8` filled, Text #ad2424) | `DARK_INK.red` #ff8e85 | Fehler, Löschen |
| Info | `blue` (#165a9a) | `DARK_INK.blue` #7db8f2 | nur Diagramme und Verweise; „Läuft“ nutzt den Akzent-Text, Hinweise Text 2 |
| Schleier hinter Dialog, Drawer | Tinte 32 % | `#05050a` 56 % | `--bd-scrim` |
| Schicht-Kategorien | `CATEGORY_COLORS` (bleibt) | dto. | nur auf Fläche und Palette |
| Diagramme | `--chart-*` (Reihen bleiben; Fläche = `--mantine-color-body`, Raster `--bd-line`, Achsen `--bd-line-strong`, Spuren Stein 2 / Tinte 4) | dto. | nur in Diagrammen |

Module (`*.module.css`) nehmen keine festen Grautöne (`gray-*`, `dark-*`, `#dee2e6`, `#f8f9fa`,
`#242424`), sondern diese Rollen: Hover-Flächen `--bd-hover`, Code, Kopf von Tabellen, Kacheln
und andere Mulden `--bd-sunk`, Trenner `--bd-line`, kräftigere Ränder `--bd-line-strong`, Karten
`--bd-surface`, neue oder hervorgehobene Zeilen `--bd-accent-soft` (Durchsicht, Schritt 12). Nur
der Grund hinter Bildern (weiße Ziffern auf Schwarz) bleibt in beiden Designs schwarz.

Weitere Rollen (Verbindungen auf der Fläche `--bd-edge`, Akzent-Linie `--bd-accent-line`,
Fokus-Hof der Felder `--bd-focus-halo`) und die Kontraste stehen im Konzept (3.1, 9) und in
[`../accessibility.md`](../accessibility.md).

`grape` (Lila) nur noch als Kategorie-Farbe („Classical models“) und für die Testzeilen der
Aufteilung, nicht für Aktionen oder Ränder (die Karte „Warum das Modell so entscheidet“ hat seit
Schritt 12 keinen lila Rand mehr).

**Dunkel:** keine satten Flächen. Status sind Zeichen (4.7), Hinweise und Fehler Notizen ohne
Fläche (statt der früher vorgeschlagenen Tönung mit 3-px-Rand, Konzept Abweichung 3), Auswahl
ist Akzent hell (`#23223f`) mit Akzent-Linie.

### 5.4 Radius

`theme.radius`, `defaultRadius: 'md'` (Konzept 3.5). Verschachtelt: innerer Radius = äußerer
minus Abstand.

| Token | px | Verwendung |
|---|---|---|
| `xs` | 6 | Form-Chips, Inline-Code, Marken |
| `sm` | 8 | Menüeinträge, Tooltips, Zeilen der Palette |
| `md` (`defaultRadius`) | 10 | Buttons, Felder, Segment, Toast |
| `lg` | 16 | Karten, Panels, Menüs, Popover (Standard von `Paper`, `Card`, `Menu`, `Popover`) |
| `xl` | 24 | Dialoge, Drawer (Innenkante), Telefon-Sheet (oben) |
| Pille | 999 | Schritt-Leiste, Meter, Avatare |
| Knoten | 14 | nur die Schicht auf der Fläche |

### 5.5 Höhe / Schatten

Tiefe statt Rahmen (Konzept 3.6): fünf leise Stufen, als Variablen, weil sie im Dunkeln anders
sind (`--bd-e1` … `--bd-e4`; `theme.shadows` verweist darauf). Im Dunkeln trägt vor allem die
Helligkeit der Fläche die Tiefe.

| Ebene | Mantine | Verwendung |
|---|---|---|
| 0 | – | Tabellen in Karten, Wells, Notiz |
| 1 | `xs` | Karten (`Paper`/`Card` mit Rand bekommen ihn von selbst), Sekundär-Buttons |
| 2 | `sm` | Knoten, schwebende Leisten und Panels, Aktionsleiste |
| 3 | `md`, `lg` | Menüs, Popover, Toast, angehobene Karte |
| 4 | `xl` | Modals, Drawer, Bottom-Sheet, gezogene Schicht |
| Hauptaktion | `--bd-btn-shadow` | nur der gefüllte Button in der Primärfarbe |

### 5.6 Theme-Ergänzungen (`src/theme.ts`)

So steht es im Theme (Konzept 3.9):

```ts
primaryShade: { light: 6, dark: 5 },
colors: { brick, gray: stone, dark: ink },
black: '#1c1b2e',
radius: { xs: 6, sm: 8, md: 10, lg: 16, xl: 24 },
shadows: { xs: 'var(--bd-e1)', sm: 'var(--bd-e2)', md: 'var(--bd-e3)', lg: 'var(--bd-e3)', xl: 'var(--bd-e4)' },
fontFamily: 'Inter, "Inter Fallback", …', fontFamilyMonospace: '"JetBrains Mono", …',
headings: { fontWeight: '650', sizes: { h1: 30, h2: 22, h3: 18, h4: 18, h5: 15, h6: 14 } },
other: { kpiSize: 48, kpiSizeHero: 72, headerHeight: 56, toolbarHeight: 52, pageWidths: PAGE_WIDTHS },
components: {
  Button: Button.extend({ classNames: /* bd-button, bd-button-primary */ }),
  ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle', color: 'gray' } }),
  Paper: Paper.extend({ defaultProps: { radius: 'lg' } }),
  Card: Card.extend({ defaultProps: { radius: 'lg', withBorder: true } }),
  Title: Title.extend({ defaultProps: { textWrap: 'balance' } }),
  Menu / Popover: { radius: 'lg', shadow: 'md', transitionProps: growIn 200 }, Tooltip: { radius: 'sm', transitionProps: growIn 120 },
  SegmentedControl: { radius: 'md', transitionDuration: 200, ease-inout },
  Modal: { radius: 'xl', shadow: 'xl', transitionProps: growIn 200 } + classNames.title Dialog.module.css (Titel Display 22),
  Drawer / DrawerRoot: { shadow: 'xl', transitionProps: slideIn 320 } + Innenkante Radius 24 (nicht bei voller Breite) + `--bd-drawer-from` je Seite,
  Badge: { tt: 'none', variant: 'outline', color: 'gray', radius: 'xs' } + Tag.module.css,
  Tabs: classNames Tabs.module.css (Register; nicht für andere Varianten oder senkrecht),
  Alert: classNames Note.module.css (Notiz; `color="red"` zusätzlich die Fehler-Klasse),
  Notification: { role: 'status', withBorder: true } + Notification.module.css (Zeichen je Farbe),
},
```

`Button` bekommt keinen Standard für `size`: die Rollen und Größen aus 4.1 setzt jede Stelle.
Die Module der Theme-Komponenten liegen in `src/components/theme/`; `StatusGlyph` und
`StatusLabel` in `src/components/status/` (4.7).

In `global.css`: die Schriften (`@font-face`, `font-display: swap`, Ersatzschriften mit den
Metriken von Inter und Fraunces), `body` auf `--bd-bg`, Seitentitel in der Display-Schrift,
Schatten der Buttons, Feldlinie und Fokus-Hof, Rand von Checkbox und Radio, Schatten von `Paper`
mit Rand, Menü-Innenabstand und Schleier, die Antworten der Buttons, Karten und Zeilen (5.7) und
die Regel für weniger Bewegung.

Die Landing (`frontend/landing/landing.css`, alle vorgerenderten Seiten) hat seit Schritt 4 des
Umsetzungsplans dieselben Werte (Konzept 3.10 und 11): die Farbrollen unter den Namen der Landing
(`--bg`, `--surface`, `--raised`, `--sunk`, `--hover`, `--line`, `--line-strong`, `--muted` = Text 2,
`--faint` = gedämpft, `--accent*`, `--ok`, `--focus`), dieselben drei Schriftdateien aus
`src/fonts/` (`plugin.ts` setzt ihre Adressen ein; Inter und Fraunces vorab geladen, Ersatzschriften
mit denselben Metriken wie in `global.css`), Radius 10/14/16, die Schatten-Stufen 1, 3, 4 und
„Hauptaktion“. Die Display-Schrift trägt dort h1, h2, Preise und die Ziffern der Schritte.

Die Zeichensprache aus 4.7 gilt auf der Landing genauso, als HTML und CSS ohne React
(`frontend/landing/signs.ts`; die Formen sind die von `StatusGlyph`, ein Test vergleicht sie):

- **Zeichen und Wort:** die Fakten unter den Buttons der Startseite und alles, was ein Tarif
  enthält (Tarif-Karten und Leistungen je Tarif auf `/de/preise/`, ohne JavaScript auch auf
  `/pricing`), stehen hinter
  dem Ring mit Haken in Erfolg statt hinter Pillen oder Aufzählungszeichen. Andere Listen behalten
  die kleine Brick-Marke.
- **Notiz:** jeder Hinweis ist eine Randbemerkung zwischen zwei Haarlinien mit Zeichen „Hinweis“
  und Leitwort in der Display-Schrift: der Rabatt für Lehre und Forschung („Rabatt.“ /
  „Discount.“; Startseite, Lehre), die Herkunft der Beispiel-Seiten („Gut zu wissen.“), das
  Drucken des Preisblatts („Tipp.“), die Übersetzung der Rechtstexte ohne JavaScript („Note.“).
  Rot nur bei echten Fehlern; die Landing hat keine.
- **Marke:** nur das Thema einer Anleitung auf ihrer Karte und „Empfohlen“ am empfohlenen Tarif
  (wie in der App). Die Zeile über einem Seitentitel („Beispiele · PyTorch“, „Für Lehrende“) ist
  eine gedämpfte Meta-Zeile, kein farbiges Etikett.
- **Register und Segment:** Die Landing hat keine Tabs; die Sprachwahl ist ein Segment.

Wo die Landing über das Konzept hinaus entscheidet:

- **Kopf:** klebt erst ab 54 rem oben, wo er eine Zeile ist; auf dem Telefon (zwei Zeilen) läuft er
  mit. Die Sprachwahl ist ein Segment wie in der App (vertiefte Spur, aktive Sprache erhöht).
- **Abschnitte** der Inhaltsseiten (Beispiel, Preise, Info-Seiten) sind wie die der Startseite und
  der Anleitungen durch Abstand und Titel getrennt, nicht durch Haarlinien.
- **Karten** (Beispiele, verwandte Anleitungen): die ganze Karte ist der Link ihres Titels, wie
  schon die Karten der Anleitungen-Übersicht; Hover hebt sie 2 px mit Akzent-Linie.
- **Tabellenköpfe** in „meta“ (Satzschreibung, gedämpft), nicht in „overline“.
- **Diagramm der Beispiele:** Ein- und Ausgang einer Schicht liegen für alle Schichten auf derselben
  Höhe unter der Oberkante, damit eine Reihe gerade verbunden ist; Namen über 14 Zeichen brechen
  neben der Brick-Marke an ihren Großbuchstaben um.
- **Dunkel:** vertieft ist auch auf der Landing `#0c0c13` (Fuß, Fakten, Diagramm, „Lehre“), also
  dunkler als die Seite wie in der App.
- Die Beispiel-Prompts der Agenten-Seite stehen in einer vertieften Fläche statt in einem getönten
  Kasten mit Balken.
- Noch nicht: das Einblenden der Abschnitte beim Scrollen (Konzept 11.5, optional) und die neuen
  Produktbilder (Schritt 11).

Ihre CSP erlaubt die Schriften (`font-src 'self'` in `nginx.conf`). Neu bleibt: `data-theme` aus
der App-Einstellung (siehe Audit F2).

### 5.7 Bewegung

Werte aus dem Konzept (3.8, 7). Eine Quelle: `src/motion.ts` (Zahlen für Mantine, Kurven, die
Übergänge `growIn` und `slideIn`); `theme.ts` legt daraus die CSS-Variablen auf `:root`.

| Token | Wert | Wofür |
|---|---|---|
| `--bd-t1` | 120 ms | Hover, Druck, Fokus, Tooltip, Hover-Fläche von Zeilen |
| `--bd-t2` | 200 ms | Menü, Popover, Dialog, Toast, Register-Strich, Segment, Hebung einer Karte |
| `--bd-t3` | 320 ms | Drawer, Sheet, Fortschrittsbogen je Epoche |
| `--bd-t4` | 520 ms | Erfolg, Kennzahl zählt hoch (Schritt 14) |
| `--bd-stagger` | 40 ms | Abstand der Karten und Zeilen nach Skeletten (Schritt 14) |
| `--bd-ease` | `cubic-bezier(0.22, 0.8, 0.24, 1)` | alles, was erscheint oder antwortet |
| `--bd-ease-in` | `cubic-bezier(0.5, 0, 0.9, 0.4)` | schließen, verlassen; Dauer × 0,7 (`exitDuration`: 200 → 140, 320 → 220) |
| `--bd-ease-inout` | `cubic-bezier(0.6, 0, 0.2, 1)` | bewegen: Register-Strich, Daumen des Segments |

| Was | Bewegung |
|---|---|
| Menü, Popover | wächst von 98 % aus der Ecke des Auslösers (`transform-origin` aus `data-position`) und blendet ein |
| Tooltip | dasselbe aus der Mitte, 120 ms |
| Dialog | wächst von 98 % aus der Mitte und blendet ein; Schleier blendet |
| Drawer | 24 px von seiner Seite + Einblendung (`--bd-drawer-from`), Sheet unten von 100 %; Schleier 32 % blendet |
| Toast | Desktop unten rechts, Telefon unten; steigt 8 px und blendet ein, blendet am Ort aus |
| Hauptaktion | Hover −1 px und dunkler; Druck `scale(0.98)` mit eingedrücktem Schatten; Fokus der Ring |
| Sekundär-Button | Druck `scale(0.98)` |
| Karte als Link/Button (`.bd-card-action`) | Hover −2 px, Schatten 3, Akzent-Linie (nur die Hebung bewegt sich) |
| Zeile in Menü und Tabelle | Hover-Fläche in 120 ms |
| Register (`RegisterList`) | der Strich gleitet zum neuen Abschnitt (nur `transform`), der Abschnitt blendet ein |
| Fortschrittsbogen (`StatusGlyph`) | wächst je Epoche, 320 ms |
| Marke der Schritt-Leiste | gleitet zum Schritt der neuen Seite (`transform`, ihre Breite folgt der des Schritts), 320 ms `--bd-ease-inout`; erscheint und geht per Einblendung |
| Schritt wechseln (Atelier-Schritt 14) | View Transition nur des Hauptbereichs: alte Seite 140 ms hinaus (−12 px gegen den Weg, `--bd-ease-in`), neue 200 ms herein (12 px aus der Richtung des Wegs); zurück gespiegelt (`data-flow-direction` an `<html>`). Kopf und untere Schritte (Telefon) sind eigene Gruppen über der Seite und stehen. Ohne View Transitions blendet nur die neue Seite ein |
| Wizard vor/zurück | der neue Schritt gleitet 16 px aus der Richtung des Wegs und blendet ein (200 ms); die Linien im Stepper füllen sich von links (`scaleX`, 200 ms) |
| Erfolg (`StatusGlyph`) | „läuft“ → „fertig“: der Bogen schließt sich vom letzten Stand zum Ring (0,6 × 520 ms), dann zeichnet sich der Haken (0,4 × 520 ms) |
| Kennzahl (`CountUp`) | die Hauptkennzahl der Ergebnisseite zählt beim ersten Erscheinen von 0 auf den Wert (520 ms, im Format der Sprache) |
| Inhalt nach Skeletten (`.bd-stagger`) | Karten und Zeilen steigen 8 px und blenden ein, 200 ms, 40 ms Abstand (`--bd-stagger`), höchstens sechs Stufen; was ein Klick aufklappt (`data-detail`), kommt ohne Wartezeit |
| Schicht greifen (Fläche) | die gezogene Schicht hängt in der Hand: `scale(1.03) rotate(-1.2deg)`, Schatten 4, 120 ms; losgelassen setzt sie sich in 200 ms; eine neu hinzugefügte setzt sich ebenso; das Vorschaubild aus der Palette hängt wie sie |
| Port beim Verbinden | die Linie gestrichelt in Akzent; passende Ports bekommen einen Hof und wachsen auf 135 %, unpassende 40 % Deckkraft, der Grund im Tooltip, 120 ms |
| Neue Verbindung | zeichnet sich von der Quelle zum Ziel (`stroke-dashoffset`, 320 ms); die Form im Ziel blendet ein (200 ms) |
| Datenfluss (Tour, laufendes Training) | ein Punkt (5 px, Akzent) wandert auf den Verbindungen in den Schritt der Tour bzw. auf bis zu zwölf Verbindungen, solange ein Training läuft; 900 ms je Runde, per `transform` (läuft ohne den Haupt-Thread); steht, solange die Fläche gezogen, gezoomt oder eine Schicht gezogen wird |

Regeln: Nur `transform` und `opacity` bewegen sich; Ausnahmen sind Farbe und Schatten beim
Zustandswechsel von Buttons und Zeilen (120 ms), der dünne Fortschrittsbogen
(`stroke-dashoffset`) und die Breite der Marke der Schritt-Leiste (ein Element außerhalb des
Flusses, so groß wie ein Button). Feste `ms`-Werte stehen nur in `motion.ts`, CSS nimmt die Variablen.
Nichts federt; endlos läuft nur der Lade-Ring. Ein Dialog oder Drawer, der erst beim Öffnen
geladen oder eingehängt wird, öffnet mit `useOpenedAfterMount`, damit er auch beim ersten Mal
hereinkommt. Mit `prefers-reduced-motion: reduce` erscheinen Panels, Dialoge, Menüs und Toasts
sofort (Mantine: `respectReducedMotion`, sonst die globale Regel), Buttons und Karten wechseln nur
Farbe und Schatten, Strich und Bogen springen, der Lade-Ring steht. Auf der Fläche folgt die
gezogene Schicht der Hand ohne Drehung, neue Verbindungen und Schichten stehen sofort da, und
statt wandernder Punkte sind die Verbindungen, auf denen Daten fließen, in Akzent gezeichnet
(dieselbe Information ohne Bewegung).

Ausnahmen der Fläche (Konzept 7.3): die Linie, die sich zeichnet (`stroke-dashoffset`), und der
Schatten 4 der gezogenen Schicht (springt). „Ziel beim Ziehen“ aus der Palette (Einfügemarke,
Hof am Zielknoten) gibt es nicht: Ablegen setzt die Schicht frei auf die Fläche, ohne sie zu
verbinden; „Verbindung löschen blendet aus“ auch nicht (React Flow nimmt sie sofort weg).

Ausnahmen von „nur transform und opacity“ seit Schritt 14 zusätzlich: der Ring und der Haken
des Erfolgs (`stroke-dashoffset`, dünne Pfade von 16 px). Die Schritt-Links starten die View
Transition selbst (`components/flow/pageTransition.ts`), weil `BrowserRouter` `<Link
viewTransition>` übergeht. Mit `prefers-reduced-motion: reduce` stehen auch View Transitions,
Wizard, Erfolg (Ring und Haken ohne Wartezeit), Kennzahl und Staffel sofort; die Pseudo-Elemente
der View Transitions haben dafür eine eigene Regel, damit ein Browser ohne sie die globale Regel
nicht mit verwirft.

✅ Die Fläche (Umsetzungsplan, Schritt 15).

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
| **kennzeichnen** (Substantiv **Kennzeichnung**) | label (labeling) | Einem Eintrag Zielwert, Klasse oder Maske geben; die Ansicht heißt „Kennzeichnen“. „Labeling“ nur einmal in der Anleitung: „Daten kennzeichnen (Labeling)“ | „labeln“, „gelabelt“, „annotieren“ (belegt durch Tags/Notizen an Trainings), „beschriften“, „taggen“ |
| **Zielwert** | target value | Der Wert der Zielspalte in einer Zeile | „Label“ |
| **Klasse** | class | Bei Bildern und bei Klassifikation in Tabellen | „Label“, „Kategorie“ (ein Spaltentyp) |
| **Maske** | mask | Die Klasse jedes Pixels | „Annotation“ |
| **offen** | unlabeled (in Zählern: open) | Noch ohne Zielwert, Klasse oder Maske („327 offen“; Filter der Tabelle „Ohne Zielwert“) | „ungelabelt“, „unbeschriftet“ |
| **Vorschlag** | suggestion | Wert aus Modell, Regel, Import, Gruppe oder Assistent, noch nicht bestätigt | „Pseudo-Label“ (nur in der Anleitung erklärt), „Vorhersage“ |
| **bestätigt** | confirmed | Von einem Menschen gesetzt oder übernommen | „geprüft“, „verifiziert“ |
| **übersprungen** | skipped | Zurückgestellt | – |
| **Quelle** | source | Mensch, Modell („Training 3“), Regel, Import, Gruppe, Assistent | „Herkunft“ |
| **Sicherheit** | confidence | Wahrscheinlichkeit der vorgeschlagenen Klasse | „Konfidenz“ |
| **Bilder** (Gruppe im Schritt Daten) / **Bestand** im Text | Images / label set | Bilder mit ihren Kennzeichnungen | „Label-Set“, „Projekt“ |
| **Vorschläge holen** | Get suggestions | Die Aktion | „Auto-Labeling“ |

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
   Teilweise vorgezogen (Konzept „Atelier“, Schritt 1): `primaryShade`, `Paper`, `Card`, Radius,
   Schatten, Schriften. ✅ `Badge` (Marke), `Tabs` (Register), `Alert` (Notiz) und
   `StatusLabel` mit Atelier-Schritt 3. ✅ erledigt (Atelier-Schritt 6): die Bausteine in
   `components/layout/` (2), Tests mit axe und die Seite `/__layout` (nur in der Entwicklung);
   dazu Dialog-Titel in der Display-Schrift. Noch keine Seite umgebaut.
6. **PR „Listen auf die Vorlage“**: Meine Netze (`/networks`, Karten mit „Bestes Training“), Trainings,
   Agenten-Aktivität auf Listen-Vorlage, Leerzustände nach Regel. Redirect `/projects`.
   ✅ erledigt (Atelier-Schritt 7, siehe 2.1): Netz-Karten mit Vorschau und bestem Training,
   Suche und Reihenfolge, Beispiel-Dialog; Trainings-Tabelle in einer Karte, gestapelte Zeilen
   und Filter-Sheet auf dem Telefon; Agenten-Aktivität mit Freigaben als `SectionCard` und
   Symbolen ohne Scheibe; Leerzustände, Skelette. Hauptaktion der Trainings heißt „Training
   starten“ (Glossar), nicht „Neues Training“. Die vorläufige `h2`-Regel (5.2) ist mit Schritt 7
   (Einstellungen) weggefallen.
7. **PR „Einstellungen“**: `/settings` mit Abschnitts-Navigation. Konto, Tarif & Verbrauch (zusammengelegt),
   API & Agenten (heute `/tokens`), Aktivität. Redirects von `/account`, `/tokens`, `/activity`.
   Kontomenü verschlanken, echte Links.
   ✅ erledigt (Atelier-Schritt 8, siehe 1.3, 1.4 und 2.5): sieben Abschnitte mit eigener Adresse
   (Profil, Sicherheit, Tarif & Verbrauch, API & Agenten, Aktivität, Ihre Daten, Konto löschen),
   Seitennavigation auf breiten Bildschirmen, Liste und Abschnittsseiten mit „‹ Einstellungen“
   auf dem Telefon. Tarif & Verbrauch legt Tarif und Verbrauch zusammen: Rechenzeit und Speicher
   als Zahl mit Meter, „Noch etwa N Trainings wie …“ nach dem letzten eigenen Training, das
   eigene Monatsbudget im Fuß, darunter Abrechnung (Paddle), Rechenzeit über das Kontingent und
   die Trainings dieses Monats. Die Agenten-Aktivität ist ein Abschnitt der Einstellungen (keine
   eigene Listenseite mehr). Kontomenü nach 1.3. Die vorläufige `h2`-Regel ist weg (5.2).

### Phase 3: Der sichtbare Ablauf (M–L, etwa 3 Wochen)

8. **PR „Ergebnisseite“**: Route `/runs/:id`, `RunView` als Detailseite mit Kopf (eine Hauptkennzahl),
   Aktionsleiste und Tabs. Drawer verlinkt dorthin. `/runs` öffnet die Seite statt des Editors.
   ✅ erledigt (Atelier-Schritt 10, siehe 2.2). Das Panel verlinkt mit „Ergebnisse ansehen“ (solange
   das Training läuft als Hauptaktion, danach neben „Alle Trainings“), ebenso die Nachricht
   „Training fertig“ und die Zeilen in `/runs`. „Erklären“ ist dabei eine normale Sekundär-Aktion
   geworden (4.1, kein Lila mehr). Offen: die Agenten-Aktivität öffnet ein Training noch im Panel
   (mit Schritt 6), die Kurven noch ohne Fläche und Marke „Beste Epoche“, Ensembles ohne
   Register. ✅ Die Kennzahl zählt hoch (Atelier-Schritt 14).
9. **PR „Schritt-Leiste“**: Daten · Netz · Training · Ergebnisse im App-Kopf mit Status. Netz-Umschalter
   am Netznamen. Untere Navigation auf dem Telefon. „Builder“ → „Editor“ (EN).
   ✅ erledigt (Atelier-Schritt 9, siehe 1.1, 1.2, 2.3): Leiste mit gleitender Marke, Umschalter
   (im Editor der Name als Feld), untere Navigation, „?“-Menü mit „Preise“ für Gäste, Speichern
   als Status, „Editor“ in EN (Test auf „Builder“ in beiden Sprachen). Offen: Tastenkürzel im
   „?“. ✅ Der Seitenwechsel mit View Transitions (Atelier-Schritt 14, siehe 5.7).
    **Gast-Demo** (nach Schritt 9, vor dem Launch; siehe 1.5): ✅ erledigt. Gäste sehen die
    Schritt-Leiste und die untere Navigation mit den Beispielen des Servers: die Beispiel-Tabelle
    mit Aufbereitung in Daten, im Training-Panel die Einrichtung mit „Anmelden, um zu
    trainieren“ und den Kurven eines Beispiels, unter Ergebnisse drei fertige Trainings (CNN auf
    MNIST, U-Net auf Shapes, Gradient Boosting auf der Tabelle) mit ihrer Ergebnisseite; eine
    Notiz sagt, wofür es ein Konto braucht. Sprache und Design der Gäste stehen neben der Leiste
    im „?“.
10. **PR „Training als Wizard“**: SetupView in drei Schritte mit festem Fuß und Kostenzeile.
    Nicht zutreffende Felder ausblenden.
    ✅ erledigt (Atelier-Schritt 13, siehe 2.4): Stepper in der Zeichensprache, fester Fuß mit
    Kosten in jedem Schritt, „Direkt starten“, „Erweitert“ und „Suche“ als aufklappbare Zeilen
    mit der aktuellen Wahl; nicht Zutreffendes steht als Satz da. Gäste behalten „Anmelden, um
    zu trainieren“ als Hauptaktion. Glossar: „Mitgelieferte Datensätze“, „Ihre Datensätze“ in
    der Auswahl (Wireframe-Schritt 11 teilweise).

### Phase 4: Feinschliff (je S–M)

11. **PR „Wording“**: Glossar umsetzen (Schlüssel in `locales/*`), Test auf verbotene Wörter.
    Backend-Zusammenfassungen als ganze Sätze (`backend/brickdnn/data/steps/*.py`,
    `django.po`).
    Teilweise erledigt (dieser PR): „Lauf/Läufe“ → „Training/Trainings“, „Demodaten“ →
    „Zufällige Testdaten“, „Versionen“ statt „Verlauf“, „Schicht“ statt „Baustein“ in den
    Erklärungen, „Aufbereitung“ statt „Pipeline“, „Free-Tarif“; Test auf „Lauf“, „Läufe“ und
    „Demodaten“; Auffüllen und Datumsbestandteile als ganze Sätze. ✅ „Builder“ → „Editor“
    (EN, mit Schritt 9; Test auf „Builder“). Offen: „Eingebaut“ → „Mitgelieferte Datensätze“, „Ihre Daten“ → „Ihre
    Datensätze“, Panel-Titel „Modell“ → „Netz“, „Label“ → „Zielspalte“, „Datenquelle“, die
    übrigen Schritt-Zusammenfassungen und der Rest der verbotenen Wörter im Test.
    ✅ Mit Umsetzungsplan Schritt 17: „Mitgelieferte Datensätze“ (EN „Sample datasets“; seit Schritt 13 der Titel der
    Auswahl-Karte im Trainings-Panel, kein kurzes Register „Mitgeliefert“ mehr) und „mitgelieferte Datensätze“ in allen Texten
    statt „eingebaut“/„built-in“, „Ihre Datensätze“ statt „Ihre Daten“ im Register (der Abschnitt
    „Ihre Daten“ der Einstellungen bleibt: er meint alle Daten des Kontos), „Trainingsdaten“
    statt „Datenquelle“ als Name der Auswahl, Panel-Titel „Netz“/„Network“ statt „Modell“;
    „Label“ für die Zielspalte kommt in den Texten nicht mehr vor. Der Test meldet jetzt auch
    „Netzwerk“, „eingebaut“, „Datenquelle“ (DE) und „built-in“, „data source“ (EN). Die
    Schritt-Zusammenfassungen und Zeilen unter den Schritten stehen im Zweig der Server-Texte.
    Mit der Durchsicht (Atelier-Schritt 12): das Ergebnis von „Ausreißer behandeln“ (Regel,
    Anteil, Zahlen), die Aufgabe in der Prüfung des Trainings („Klassifikation: 18 Merkmale → 2
    Klassen“, ohne Dativ-Falle), der Inspektor („8×8 Pixel“), die Permutation Importance, die
    Verbindung „Merkmale“ eines Hybrid-Netzes und die Werte einer Suche („keine“, „0,0604“) auf
    Deutsch. ✅ Nach der Durchsicht auch die Zeilen unter den Schritten („Grenzen 1,2 … 3,4 ·
    16 Ausreißer“), die Sätze der Merkmalsauswahl, die Aktivität der Agenten und die Texte der
    Freigaben (Vorlagen in `messages.py` und `activity_texts.py`).
12. **PR „Telefon-Editor“**: senkrechtes Auto-Layout unter `sm`, Mindestzoom, Bottom-Sheets.
    ✅ erledigt (Atelier-Schritt 16, siehe 2.3 Telefon): Schichten untereinander in voller
    Breite, Klammern für Skip-Verbindungen, Mindestzoom 100 %, Palette und Eigenschaften als
    Sheets, Aktionsleiste „+ · Eigenschaften · Trainieren“.
13. **PR „Preise aus einer Quelle“**: eine Preis-Komponente für EN und DE; „≈ N Trainings wie …“ pro
    Tarif. Landing folgt der Design-Wahl der App.
    ✅ erledigt (Umsetzungsplan Schritt 17): die Tarife als Daten an einer Stelle
    (`src/billing/planData.ts`, die Website liest sie über `landing/site.ts`, der Server dieselben
    Werte aus `settings.env`, ein Test vergleicht); was eine Tarif-Karte enthält, sagt
    `src/billing/planCard.ts` für die App und für `/pricing` und `/de/preise/` mit den Texten der
    App (`plans` in `locales/<lang>/plans.ts`), EN und DE aus einer Quelle; jede Karte nennt
    „≈ N Trainings wie das kleine CNN auf MNIST pro Monat“ (das Beispiel braucht etwa 1,5
    CPU-Minuten). Preise, Grenzen und Paddle-IDs sind unverändert. Abweichung: die Vergleichs-
    tabelle und die Texte unter den Karten der Website bleiben eigene Seiteninhalte je Sprache
    (`landing/content/pricing.*.ts`), mit den Zahlen aus derselben Quelle.
14. **PR „Dunkler Modus“**: dezente Alerts und Auswahlen, Primär `brick-5`.
    Teilweise erledigt (Konzept „Atelier“, Schritt 1): Primär `brick-5`, Tinte statt Grau, ruhigere
    Status-Farben (`DARK_INK`), Auswahl-Fläche `#23223f`. ✅ Alerts als Notizen ohne Fläche
    (Atelier-Schritt 3).

**Zuerst umbauen:** Editor-Werkzeugleiste und Training-Panel (Phase 1), weil dort neue Leute
ankommen. Danach die Listen (einfach, viel Wiederverwendung) und zuletzt der große Umbau mit
Ergebnisseite und Schritt-Leiste.
