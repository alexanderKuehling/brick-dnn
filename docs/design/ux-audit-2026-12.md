# UX-Audit Brick DNN

Stand: 9. Dezember 2026, Commit `a2d2e38`. Ich habe die App lokal mit echten Daten laufen lassen
(Backend + Worker, `setup.mjs` aus `frontend/landing/screenshots/`: zwei Konten, Feldversuchs-Tabelle
mit Aufbereitung, vier fertige Trainings, ein laufendes Training, geteiltes Netz mit Kommentar,
MCP-Aufrufe). Für Preise und Abrechnung lief der Server mit den Tarifen aus
`deploy/sites/brickdnn.com/settings.env` und einer Paddle-Sandbox-Attrappe.

Jeder Hauptbildschirm ist bei 1280×900 und 390×844 aufgenommen, jeweils hell und dunkel, die
wichtigsten auch auf Deutsch: 338 Bilder (Name `<id>--<d|m>-<light|dark>.png`; nicht im
Repository). Unten verweise ich auf Bilder mit ihrer `id`.

Bewertet habe ich vor allem aus zwei Blickwinkeln: **Wie schnell kommt eine neue Person zu ihrem
ersten trainierten Modell?** Und: **Wie leicht findet sie den Weg zum Bezahlen, sobald sie mehr
braucht?**

---

## Kurzfassung: die 10 größten Probleme

Sortiert nach Wirkung auf „erstes trainiertes Modell“ und „Bezahlen“.

| # | Problem | Schwere | Aufwand |
|---|---|---|---|
| 1 | **Die Hauptaktion im Editor heißt „Export .py“, nicht „Trainieren“.** „Export“ ist der einzige gefüllte Button, „Train“ ist grau, auf dem Handy nur ein ▷-Symbol ohne Text, und rechts steht „Das Netz ist gültig und bereit für den Export“. | hoch | S |
| 2 | **Das erste Training läuft standardmäßig auf Zufallsdaten.** Wer das MNIST-Beispiel offen hat und auf „Train“ klickt, bekommt „Demo data“ vorausgewählt, deren Zahlen laut eigenem Hinweis „nichts über echte Genauigkeit“ sagen. MNIST wird nur nach einer Registrierung aus dem Training heraus vorgewählt. | hoch | S |
| 3 | **Der Weg Daten → Netz → Training → Ergebnis ist nirgends sichtbar.** Daten ist eine eigene Seite, Training und Ergebnisse stecken in einer Schublade (Drawer) des Editors, Läufe gibt es zweimal (Tab im Drawer und Seite `/runs`). Wer einen Lauf aus `/runs` oder der Agenten-Aktivität öffnet, landet im Editor, und der Lauf liegt dann über einem fremden Netz (U-Net-Ergebnis über dem CNN, `t07-run-unet`). | hoch | L |
| 4 | **Ergebnisse und Vorhersage sind vergraben.** Ein fertiger Lauf hat keine eigene Seite und keine URL. Er ist eine lange Scrollstrecke in einem Drawer namens „Train this network“. „Try the model: predict“ ist ein eingeklapptes Element ganz unten, nach Konfusionsmatrix, Klassentabelle, Erklärung, Log und Downloads. Löschen steht mitten zwischen den Downloads. | hoch | M |
| 5 | **Auf dem Handy ist der Editor kaum nutzbar, und die Registrierung fehlt im Header.** Das Netz wird in eine 390 px breite Fläche gequetscht (Schrift etwa 6 px), die Werkzeugleiste braucht zwei Zeilen, es gibt zwei getrennte Menüs (☰ und Avatar), und „Sign up“ ist unter 576 px ausgeblendet. | hoch | M |
| 6 | **Die Werkzeugleiste bricht schon bei 1280 px in zwei Zeilen um, und mit offenem Kommentar-Panel werden Beschriftungen abgeschnitten** („Fil“, „Cod“, „Trai“, „Export .p“, `s03-comments`). | mittel | S–M |
| 7 | **Navigation doppelt und uneinheitlich.** „Data“ steht im Header und noch einmal als „Data preparation“ im Kontomenü, dazu „My networks“ zweimal. Die Landing sagt „Open the editor“, die App „Builder“, auf Deutsch heißt er „Editor“. Die englische Preisseite ist eine App-Seite mit App-Header, die deutsche eine Landing-Seite mit anderem Header und anderem Layout. | mittel | M |
| 8 | **Begriffe sind uneinheitlich, und es gibt gemischt-sprachige Sätze.** Netz/Modell, Lauf/Training, Tabelle/Datenquelle/Aufbereitung/Datensatz/„Ihre Daten“/„Demodaten“/„Eingebaut“, Schicht/Baustein/Layer. Vom Server kommen Sätze wie „81 fehlende Werte in 2 columns with the median gefüllt.“ und „Erkannt: classification.“, im Menü steht „Tarif Free“. | mittel | M |
| 9 | **Der Weg zum Bezahlen ist schwach.** Tarif und Verbrauch tauchen nur im Kontomenü und in der Mitte einer langen Kontoseite auf. Die Preisseite rechnet in abstrakten „CPU-Stunden“, obwohl das Training-Panel schon schätzt, wie viele Trainings dieser Art noch in den Monat passen. Beim „Free“-Tarif bricht der Button „Manage on your account page“ in zwei Zeilen. | mittel | S–M |
| 10 | **Seiten haben kein gemeinsames Gerüst.** Jede Seite hat ihre eigene Breite (Konto `sm`, Tokens/Aktivität `md`, Netze `lg`, Läufe `xl`, Daten randlos), deshalb beginnen Überschriften an verschiedenen Stellen. Es gibt keine gemeinsame Seitenkopf- oder Leerzustand-Komponente. Buttons kommen in sechs Größen und vier Varianten vor, Akzente in Blau-Indigo, Lila („Explain“), Gelb und Grün. | mittel | M |

Daneben kleinere, aber sichtbare Punkte: Der dunkle Modus wirkt durch große, satte
Farbflächen schwer. Die Landing-Seite ignoriert die Hell/Dunkel-Wahl der App. Fehlertexte kommen
roh vom Server („No active account found with the given credentials“, „Request failed
(HTTP 500)“). Und in den Eigenschaften einer Schicht stehen die eigentlichen Einstellungen erst
unter drei Erklärblöcken.

---

## Was schon gut ist (nicht kaputt machen)

- **Barrierefreiheit ist ernst genommen**: eigener Fokusring mit mindestens 3:1 in beiden Themen
  (`global.css`), nachgeschärfte Textfarben für Kontrast (`theme.ts`, `LIGHT_INK`,
  `DIMMED_*`), Skip-Link, `aria-label` an allen Symbol-Buttons, reduzierte Bewegung, 16 px in
  Feldern auf Touch, große Tippflächen.
- **Fehler im Netz werden gut erklärt** („Conv2d: Kernel size 16 is larger than the (padded)
  input size 14“, `b04-builder-errors`), direkt an der Schicht und in der Liste.
- **Die Daten-Aufbereitung ist stark**: Schritte mit Ergebnis-Satz, Bereitschafts-Tab
  („Ready for training“), Warnungen mit Ein-Klick-Lösung (`d03`, `d07`).
- **Das Training-Panel schätzt die Rechenzeit** und sagt, wie viel vom Monat übrig ist
  (`t01c-train-setup-bottom`). Das ist das beste Verkaufsargument der App und steht bisher nur
  dort.
- **Die Landing-Seiten** sind ruhig, schnell, gut lesbar und auf dem Handy sauber (`l01`–`l10`).
- **Die Preisseite in der App** ist klar aufgebaut, mit Vergleichstabelle und „Good to know“
  (`c04-pricing-app-full`).

---

## Befunde nach Bereich

Format: **Was/Wo**, **Warum es weh tut**, **Fix**. Schwere und Aufwand stehen in der Überschrift.

### A. Informationsarchitektur und Navigation

#### A1 · Kein sichtbarer Gesamtablauf (hoch, L)
- **Was/Wo:** Die App hat vier Orte, die zusammen einen Ablauf bilden, aber nicht so aussehen:
  `/data` (Seite), `/app` (Editor), Training (Drawer im Editor, `TrainingDrawer.tsx`) und
  Ergebnisse (derselbe Drawer, Tab „Runs“, plus eigene Seite `/runs`). „Train with this data“ auf
  der Datenseite springt in den Editor und öffnet dort den Drawer, und zwar auf dem Netz, das
  gerade zufällig offen ist (`DataPage.tsx:632`).
- **Warum:** Eine neue Person sieht nicht, was als Nächstes kommt und wo sie gerade steht. Der
  Ablauf, den die Landing verspricht („1 Build · 2 Train · 3 Export“), taucht in der App nicht
  auf.
- **Fix:** Eine Schritt-Leiste im App-Kopf: **Daten · Netz · Training · Ergebnisse**, mit Status
  pro Schritt (erledigt, aktiv, fehlt) und genau einer Hauptaktion pro Ansicht. Siehe
  `wireframe.md`, Abschnitte 1 und 3.

#### A2 · Ergebnisse haben keine eigene Seite (hoch, M)
- **Was/Wo:** Ein Lauf öffnet sich nur im Drawer (`RunsPage.tsx:451` navigiert zu `/app` mit
  `state.openTraining`; ebenso `AgentActivityPage.tsx:127`). Es gibt keine URL `/runs/<id>`. Der
  Drawer-Titel bleibt „Train this network“ (`TrainingDrawer.tsx:111`), auch wenn ein fertiger Lauf
  eines anderen Netzes gezeigt wird (`t07-run-unet`: U-Net-Ergebnis über dem CNN im Editor).
- **Warum:** Ergebnisse kann man nicht verlinken, nicht als Lesezeichen speichern und nicht
  „zurück“ ansteuern. Netz und Lauf passen sichtbar nicht zusammen, das verwirrt. Ausgerechnet
  das Wertvollste (das trainierte Modell) hat den schwächsten Platz.
- **Fix:** Route `/runs/:id` mit der bestehenden `RunView` als Detailseite, oben eine
  Aktionsleiste (**Vorhersagen** · Herunterladen · Ins Netz laden · ⋯). Der Drawer zeigt nur noch
  Einrichten und Live-Fortschritt und verlinkt auf die Seite. Bis dahin als Zwischenschritt: im
  Drawer-Titel den Laufnamen zeigen, und wenn der Lauf zu einem anderen Netz gehört, ein Hinweis
  mit „Netz dieses Trainings laden“.

#### A3 · Zwei Läufe-Listen (mittel, M)
- **Was/Wo:** Tab „Runs“ im Drawer (`t03-runs-tab`) und Seite „Runs“ (`r01-runs`) zeigen
  dasselbe in zwei Formen. Von der Seite geht es in den Drawer, vom Drawer über „Compare runs“ auf
  die Seite.
- **Warum:** Man weiß nicht, welche Liste die „richtige“ ist. Die Pfade zwischen beiden sind
  Sprünge über die ganze App.
- **Fix:** Eine Liste: die Seite `/runs` (gefiltert auf das aktuelle Netz, wenn man aus dem Editor
  kommt). Der Drawer zeigt höchstens die letzten drei Läufe dieses Netzes mit Link
  „Alle Trainings“.

#### A4 · Kopfzeile und Kontomenü doppeln sich (mittel, S)
- **Was/Wo:** `AppHeader.tsx`: Header „Builder · Data · My networks · Runs · Pricing“, im
  Kontomenü noch einmal „My networks“ und „Data preparation“ (= Data), dazu „API tokens“, „Agent
  activity“, „Account“ (Zeilen 270–302). Menüeinträge sind `onClick={navigate}` und keine Links,
  lassen sich also nicht in einem neuen Tab öffnen. Die Rechtsseiten im selben Menü sind dagegen
  echte Links.
- **Warum:** Doppelte Einträge mit verschiedenen Namen („Data“ und „Data preparation“) lassen
  vermuten, es seien verschiedene Orte. Fehlendes Öffnen in neuem Tab bremst erfahrene Leute.
- **Fix:** Das Kontomenü enthält nur Konto-Dinge: Tarif und Verbrauch, Einstellungen, API &
  Agenten, Agenten-Aktivität, Sprache, Design, Abmelden. Alle Einträge als `component={Link}`.

#### A5 · Arbeitsbereich wechseln ist versteckt (mittel, M)
- **Was/Wo:** Gespeicherte Netze öffnet man nur über „My networks“ (`p01-projects`). Das
  Datei-Menü im Editor kennt „Neues Netz“, „JSON öffnen“ und 19 Beispiele mit langen
  Beschreibungen, aber nicht „Gespeichertes Netz öffnen“ (`b07-file-menu`). Speichern ins Konto
  ist ein unbeschriftetes Disketten-Symbol neben „Save as JSON file“ im Menü.
- **Warum:** Netz wechseln ist eine Kernaktion, braucht aber einen Seitenwechsel. Zwei Arten
  „Speichern“ mit unterschiedlichem Ort verwirren.
- **Fix:** Netz-Umschalter am Netznamen (▾: Zuletzt geöffnet, Alle Netze, Neues Netz, Aus
  Beispiel …). Speichern als beschrifteter Button bzw. als Status „Gespeichert ✓“, Datei-Export ins
  Menü „⋯“. Beispiele in einen eigenen Dialog „Aus Beispiel beginnen“ mit Karten.

#### A6 · Landing und App gehen getrennte Wege (mittel, M)
- **Was/Wo:** Das App-Logo führt zu `/app` und nie zurück zu Anleitungen oder Beispielen. In der
  App gibt es keine Hilfe außer der Editor-Tour. Die englische Preisseite `/pricing` ist eine
  App-Seite (`l07-pricing-en`: App-Header „Builder · Data“, Log in/Sign up), die deutsche
  `/de/preise/` eine Landing-Seite (`l08-pricing-de`) mit eigenem Layout und eigener Tabelle.
- **Warum:** Zwei verschiedene Kopfzeilen und zwei Preis-Designs für dasselbe Produkt wirken
  zusammengestückelt. Wer in der App Hilfe sucht, findet die guten Anleitungen nicht.
- **Fix:** In der App ein Hilfe-Menü „?“ mit Tour, Anleitungen, Beispielen und Kontakt. Die
  Preise aus einer Quelle: entweder beide Sprachen als App-Seite mit Checkout oder beide als
  Landing-Seite, die für den Kauf in die App springt.

### B. Onboarding und Weg zum ersten Modell

#### B1 · Primäraktion „Export“ statt „Trainieren“ (hoch, S)
- **Was/Wo:** `builder/Toolbar.tsx:383–399` macht „Export .py“ zum gefüllten Primär-Button,
  „Train“ (`:441–470`) zu `variant="default"`, auf dem Handy zum Symbol ▷ ohne Text. Der Text
  rechts (`i18n/locales/en/builder.ts:202–203`): „The network is valid and ready to export.“ bzw.
  „… needs fixing before export.“ Alle Screenshots `b0*`.
- **Warum:** Die Seite schiebt Leute zum Code-Download und damit aus dem Produkt heraus, statt
  zum Training, also zu dem, wofür man ein Konto anlegt und später bezahlt.
- **Fix:** „Trainieren“ gefüllt (auch auf dem Handy mit Text), „Code“ und „Export“ sekundär bzw. im
  Menü. Text: „Das Netz ist gültig – bereit zum Training.“ Die Tour endet mit „Jetzt
  trainieren“ als Button, nicht mit „Done“.

#### B2 · Demodaten als Vorauswahl (hoch, S)
- **Was/Wo:** `training/settings.ts:1460` setzt `DEFAULT_SOURCE = { tab: 'random' }`. Die
  Zuordnung „MNIST-Netz → MNIST-Daten“ (`matchingBuiltin`) läuft nur nach Login/Registrierung aus
  dem Training heraus (`BuilderPage.tsx:224–240`, `:1227`). `t02-train-setup-builtin` zeigt für
  „Small CNN (MNIST)“: „Demo data … The numbers say nothing about real-world accuracy.“
- **Warum:** Das erste Erfolgserlebnis wird verschenkt: Das Training läuft, aber das Ergebnis
  bedeutet nichts.
- **Fix:** Immer, wenn noch keine eigene Wahl gespeichert ist, den passenden mitgelieferten
  Datensatz vorwählen (gleiche Logik wie `matchDataset`). „Demodaten“ umbenennen in
  „Zufallsdaten (nur Funktionstest)“ und ans Ende der Auswahl stellen.

#### B3 · Die Tour erklärt nur den Editor (mittel, M)
- **Was/Wo:** `builder/Onboarding.tsx:72–78`: fünf Schritte (Palette, Verbinden, Prüfung, Code,
  Training). Beim ersten Besuch liegt schon das MLP-Beispiel auf der Fläche (`b00`). Der leere
  Zustand mit den Startkarten (`b11-builder-empty-user`) ist gut, erscheint aber nur nach
  „Neues Netz“.
- **Warum:** Die Tour zeigt, wie man baut, aber nicht den Weg bis zum ersten trainierten Modell
  (Daten wählen, Training starten, Ergebnis lesen, vorhersagen).
- **Fix:** Eine Checkliste „Erste Schritte“ (3–4 Punkte mit Häkchen: Beispiel öffnen ·
  Trainieren · Ergebnis ansehen · Vorhersage probieren), sichtbar in der Schritt-Leiste oder als
  kleine Karte, bis alles erledigt ist. Die Tour bleibt kurz und optional.

#### B4 · Training braucht ein Konto, sagt das aber spät (mittel, S)
- **Was/Wo:** Erst im Drawer steht „Log in to train“ (`t10-train-anon`). Auf dem Handy fehlt
  „Sign up“ im Header (`AppHeader.tsx:218`, `visibleFrom="xs"`), sichtbar ist nur „Log in“
  (`a01`–`a03`, Handy).
- **Warum:** Neue Besucher auf dem Handy, also Landing-Traffic, sehen keinen Weg zur
  Registrierung.
- **Fix:** Auf dem Handy „Registrieren“ statt „Anmelden“ zeigen (Anmelden ins Menü). Am
  Trainieren-Button für Gäste ein kleines Schloss mit Tooltip „kostenloses Konto nötig“.

#### B5 · Registrieren ohne Ausblick (niedrig, S)
- **Was/Wo:** `a02-register`: nüchternes Formular. Was danach passiert, steht nicht da, obwohl
  `?src=` und `returnState` den Rückweg kennen.
- **Fix:** Eine Zeile „Danach geht es direkt zurück zu Ihrem Netz und dem Training“, wenn man aus
  dem Training kommt.

### C. Konsistenz

#### C1 · Keine Regel für Primär-Buttons (mittel, S)
- **Was/Wo:** Primär (gefüllt) sind: im Editor „Export .py“, auf der Datenseite „Train with this
  data“, im Readiness-Tab zusätzlich „Create training dataset“ (gleiche Ansicht, `d07`), in
  „My networks“ „New network“, im Konto „Turn on…“ (2FA) **und** „See plans“ (`c01-account-full`),
  in „Runs“ „Share comparison…“. Datenseite: „Import data“ ist hell gefüllt, in Netzen ist
  „Open in builder“ hell gefüllt. Run-Ansicht: „Weights (.pt)“ gefüllt neben „Explain the model“
  in Lila.
- **Warum:** Das Auge findet nicht, was hier „das Wichtigste“ ist. Mehrere Primär-Buttons pro
  Ansicht heben sich gegenseitig auf.
- **Fix:** Genau ein gefüllter Button pro Ansicht (siehe Komponentenregeln in `wireframe.md`).
  Lila (`grape`) für „Erklären“ abschaffen, dort `light` in der Primärfarbe.

#### C2 · Button-Größen und -Varianten wild gemischt (niedrig, S)
- **Was/Wo:** Code-Zählung: `variant="light"` 152×, `subtle` 82×, `default` 79×, `outline` 10×,
  Größen `compact-xs` 20×, `xs` 13×, `compact-sm` 11× neben dem Standard. Löschen erscheint als
  roter Subtle-Button zwischen Downloads (`t04e-run-cnn-bottom`), im Konto als hellroter Button.
- **Fix:** Drei Stufen (Primär gefüllt, Sekundär `default`, Tertiär `subtle`), zwei Größen
  (`sm` in Karten und Tabellen, `md` in Kopfzeilen), Löschen immer im Menü „⋯“ oder in einer
  Gefahrenzone, nie neben Download-Buttons.

#### C3 · Seitenbreiten und Überschriften (mittel, M)
- **Was/Wo:** `Container size=` `sm` (Konto, `AccountPage.tsx:481`), `md` (Tokens
  `ApiTokensPage.tsx:279`, Aktivität `AgentActivityPage.tsx:226`), `lg` (Netze
  `ProjectsPage.tsx:215`), `xl` (Läufe `RunsPage.tsx:284`), Daten ganz ohne. Überschriften:
  `Title order={2}` als Seitentitel, darunter mal `order={3} size="h4"`, mal `order={4}`, mal
  `order={5}`. Es gibt keine gemeinsamen Komponenten für Seitenkopf, Leerzustand oder
  Abschnitt.
- **Warum:** Beim Wechsel zwischen Seiten springt der Inhalt hin und her. Jede neue Seite wird
  wieder anders.
- **Fix:** `PageShell` (Breite je Vorlage: Liste/Einstellungen `lg`, Detail `xl`, Editor
  randlos), `PageHeader` (Titel, ein Satz, rechts eine Hauptaktion), `EmptyState`,
  `SectionCard`. Überschriften: Seite `h1` (optisch h2), Abschnitt `h2` (optisch h4), Karte `h3`
  (optisch h5).

#### C4 · Badges (niedrig, S)
- **Was/Wo:** Meist `tt="none"` von Hand, in „My networks“ aber „5 LAYERS“ in Großbuchstaben
  (`p01-projects`), im Konto „TEST MODE“.
- **Fix:** `Badge.extend({ defaultProps: { tt: 'none' } })` im Theme.

#### C5 · Text sehr oft klein und grau (niedrig, M)
- **Was/Wo:** `size="xs"` 327×, `size="sm"` 396×, `c="dimmed"` 441×. Run-Ansicht und
  Training-Panel bestehen großteils aus 12-px-Grautext.
- **Warum:** Hierarchie über „noch kleiner, noch grauer“ ermüdet und ist auf dem Handy schwer
  lesbar.
- **Fix:** Fließtext in Panels `sm` (14 px) in normaler Farbe, `xs` nur für Metadaten unter einem
  Wert. Erklärtexte hinter ein ⓘ oder ein „Mehr“.

### D. Wording und Sprache (EN/DE)

#### D1 · Begriffe für dieselben Dinge (mittel, M)
- **Was/Wo:** Zählung in `src/i18n/locales/de`: „Netz“ 111×, „Netzwerk“ 1×, „Modell“ 99× (auch für
  das ungespeicherte Netz: rechtes Panel heißt „Modell“/„Model“). „Lauf/Läufe“ 92× neben
  „Training/Trainings“ 300×. „Schicht“ 78×, „Baustein“ 13×, „Layer“ 21× (Landing: „Bricks“).
  Daten: „Imported tables“, „Preparations“, „Training dataset“, „Your datasets“, „Your data“,
  „Demo data“, „Built-in“, im Code „data source“. EN „Builder“, DE „Editor“, Landing „editor“.
- **Warum:** Neue Leute müssen raten, ob „Datensatz“ und „Aufbereitung“ dasselbe sind, und was
  „Lauf“ gegenüber „Training“ ist.
- **Fix:** Glossar in `wireframe.md`, Abschnitt 6, durchziehen, in `docs/translations.md`
  festhalten und per Test prüfen (verbotene Wörter in `locales`).

#### D2 · Gemischt-sprachige Sätze vom Server (mittel, M)
- **Was/Wo:** `c08-data-de`: „81 fehlende Werte in 2 columns with the median gefüllt.“
  `backend/brickdnn/data/steps/missing.py:517` setzt den Satz aus englischen Teilen zusammen
  (`plural()` in `backend/brickdnn/data/steps/text.py:45` hängt englische Nomen an), und
  `backend/locale/de/LC_MESSAGES/django.po:7158` übersetzt nur den Rahmen („{0} in {1} {2}
  gefüllt.“). „Added 2 columns (year, day of year) from 1 date column …“ ist gar nicht zur
  Übersetzung markiert (f-String in `backend/brickdnn/data/steps/dates.py:150`). Dazu „Erkannt:
  classification.“ und im Menü „Tarif Free · 21,9 von 60 CPU-Min.“ (`c13-menu-de`).
- **Warum:** Wirkt unfertig, gerade bei deutschsprachigen Hochschulen, der Hauptzielgruppe.
- **Fix:** Jede Zusammenfassung als ganzer übersetzbarer Satz mit `ngettext` (Plural im Satz,
  nicht im Nomen). Ein Test, der alle Schritt-Zusammenfassungen auf Deutsch erzeugt und nach
  englischen Wörtern sucht. Aufgabentyp und Tarifnamen über Übersetzungsschlüssel („Free-Tarif“).

#### D3 · Rohe Fehlermeldungen (niedrig, S)
- **Was/Wo:** `a04-login-error`: „No active account found with the given credentials“ (Text von
  SimpleJWT, `pages/LoginPage.tsx:135` zeigt `err.message`). `d01-data`: „Cannot load the step
  types – Request failed (HTTP 500).“ (Auslöser war ein Import-Deadlock im Dev-Server direkt nach
  dem Neustart, `backend/brickdnn/data/steps/base`. Die Anzeige ist trotzdem typisch.)
- **Fix:** Fehler auf Klartext abbilden („Benutzername oder Passwort stimmt nicht. Passwort
  vergessen?“, „Der Server hat gerade nicht geantwortet. Erneut versuchen“). Technische Details
  einklappbar.

### E. Mobile

#### E1 · Netz auf dem Handy nicht lesbar (hoch, M)
- **Was/Wo:** `b02-builder-cnn--m-light`: 12 Schichten in drei Reihen zu je vier, `fitView` mit
  `maxZoom: 1` (`BuilderPage.tsx:1395`) zoomt auf etwa 0,35, die Schrift in den Knoten ist kaum
  6 px.
- **Warum:** Auf dem Handy kann man das Netz weder lesen noch sinnvoll anfassen. Die Landing
  verspricht aber „See every shape“.
- **Fix:** Unter `sm` automatisch senkrecht anordnen (eine Spalte, Knoten in voller Breite), beim
  Öffnen auf die erste Schicht zoomen statt alles einzupassen, oder eine Listenansicht der
  Schichten mit Formen als Alternative zur Fläche.

#### E2 · Zu viel Kopf, zwei Menüs (mittel, M)
- **Was/Wo:** Header (56 px) plus zweizeilige Werkzeugleiste (etwa 95 px) belegen knapp 20 % der
  Höhe. Navigation steckt im ☰-Menü, Konto im Avatar-Menü, Datei im „File“-Menü, Eigenschaften
  hinter einem Regler-Symbol (`b10-phone-menu`, `b09-account-menu`).
- **Fix:** Unten eine Leiste mit den vier Schritten (Daten · Netz · Training · Ergebnisse), oben
  nur Logo, Netzname (Umschalter) und Avatar. Ansichtsaktionen in einer kontextabhängigen Leiste
  über der unteren Navigation (siehe `wireframe.md`, App-Shell Telefon).

#### E3 · Tabellen und Filter auf dem Handy (niedrig, M)
- **Was/Wo:** `r01-runs--m-*`: Die Filter füllen den ersten Bildschirm, die Tabelle scrollt
  seitlich. Datenseite: der Name wird zu „Field trials“ gekürzt, die Aktionen daneben sind
  unbeschriftete Symbole (`d02--m`).
- **Fix:** Filter hinter einen Button „Filter (2)“ in einem Bottom-Sheet. Läufe als gestapelte
  Zeilen (Name, Status, Kennzahl). Datenseite mit Titelzeile in voller Breite.

#### E4 · Drawer auf dem Handy (niedrig, S)
- **Was/Wo:** Eigenschaften (340 px) und Ebenen (280 px) lassen auf 390 px einen schmalen,
  nutzlosen Streifen der Fläche stehen (`b03--m`, `b05-palette-drawer`).
- **Fix:** Unter `sm` volle Breite oder als Bottom-Sheet mit halber/voller Höhe.

### F. Dunkler Modus

#### F1 · Schwere Farbflächen (niedrig, S–M)
- **Was/Wo:** Im Dunkeln werden „light“-Alerts und ausgewählte Elemente zu großen, satten Flächen:
  Grün „Ready to train“, Braun-Orange (#733c00) „Uses the split…“, Marineblau für die gewählte
  Datensatz-Karte und markierte Tabellenzeilen (`t01-train-setup--d-dark`, `r02-runs-compare`).
  Der Kontrast stimmt (Text 8,8:1), aber die Flächen erschlagen den Inhalt.
- **Fix:** Im dunklen Thema Alerts mit dezentem Hintergrund (etwa 12 % Farbe) und farbigem
  linkem Rand. Ausgewählte Zeilen mit Rand oder leichter Tönung statt Vollfläche. Umsetzbar über
  `cssVariablesResolver.dark` in `theme.ts`.

#### F2 · Landing folgt nicht der App-Einstellung (niedrig, S)
- **Was/Wo:** `landing.css` nutzt nur `prefers-color-scheme`. Wer in der App „hell“ wählt, sieht
  die Landing dunkel und umgekehrt.
- **Fix:** Ein kleines Inline-Skript auf der Landing liest `mantine-color-scheme-value` aus
  localStorage und setzt `data-theme`, oder die App-Wahl wird bewusst nur in der App
  gespeichert und das so dokumentiert.

#### F3 · Primärfarbe im Dunkeln matt (niedrig, S)
- **Was/Wo:** Gefüllte Buttons nehmen im Dunkeln `brick-8` (#2724ae) auf #242424: guter
  Textkontrast, aber der Button selbst hebt sich kaum ab (etwa 1,6:1).
- **Fix:** Im Dunkeln `brick-6`/`brick-5` für gefüllte Buttons (weißer Text bleibt über 4,5:1).

### G. Leer-, Lade- und Fehlerzustände

#### G1 · Leerzustände uneinheitlich (mittel, S–M)
- **Was/Wo:** Gut: leere Editor-Fläche mit Startkarten (`b11`), Daten-Willkommen
  (`DataPage.tsx:997`). Schwach: Läufe zeigen nur grauen Text (`RunsPage.tsx:414`), „Compare“
  einen Satz, Tokens einen Button ohne Erklärung. Für ein neues Konto ohne Netze, Läufe und Daten
  gibt es keinen Hinweis, womit man anfängt.
- **Fix:** Eine `EmptyState`-Komponente (Symbol, Titel, ein Satz, eine Hauptaktion, ein Link) und
  die Regel: Jeder Leerzustand führt zum nächsten Schritt im Ablauf („Noch keine Trainings – Netz
  öffnen und trainieren“).

#### G2 · Laden ohne Aussage (niedrig, S)
- **Was/Wo:** Viele Ansichten zeigen nur `<Loader />` mittig (Projekte, Tokens, Aktivität,
  Drawer).
- **Fix:** Skelett-Zeilen/-Karten in Listen, Loader mit Text nach 1 s („Lade Läufe …“).

#### G3 · Fehler-Alerts sind gut, aber technisch (niedrig, S)
- **Fix:** siehe D3. Dazu eine gemeinsame Funktion `friendlyError(err)`.

### H. Visuelle Hierarchie

#### H1 · Eigenschaften: Einstellungen erst ganz unten (mittel, S)
- **Was/Wo:** `b03-builder-selected`: Nach dem Namen kommen Beschreibung, Output-Form, Parameter,
  „How the parameters add up“, „Receptive field“, „Connections“ mit zwei Auswahlfeldern, und erst
  dann „Settings“, bei 900 px Höhe unterhalb der Falz.
- **Warum:** Das häufigste Ziel (Filter, Kernel, Padding ändern) braucht jedes Mal Scrollen.
- **Fix:** Reihenfolge: Name · Kennzahlen (Form, Parameter) · **Einstellungen** · Verbindungen ·
  „Wie es rechnet“ (eingeklappt).

#### H2 · Lauf-Ansicht ohne Zusammenfassung oben (hoch, M)
- **Was/Wo:** `t04*`: Oben stehen acht gleich große Kacheln (Loss, Val-Loss, Accuracy, Epoche,
  Zeit, Parameter, Test). Die eine Zahl, die zählt (Test-Genauigkeit 98,6 %), steht in der
  dritten Reihe. Aktionen (Gewichte, Vorhersagen) kommen erst nach etwa 3000 px.
- **Fix:** Kopf: Name, Status, **eine** Hauptkennzahl groß, dazu ein Satz („98,6 % der
  Testbilder richtig“), darunter die Aktionsleiste. Danach Abschnitte als Tabs oder Anker:
  Verlauf · Bewertung · Erklärung · Dateien · Protokoll.

#### H3 · Werkzeugleiste bricht um und schneidet ab (mittel, S–M)
- **Was/Wo:** Bei 1280 px mit Palette (230) und Eigenschaften (330) bleiben etwa 720 px, die
  Leiste wird zweizeilig (`b02`). Mit Kommentar-Panel sind die Labels abgeschnitten
  (`s03-comments`, `Toolbar.tsx:234` ist `wrap="nowrap"`).
- **Fix:** Unterhalb einer Containerbreite (Container Query) die Sekundär-Buttons zu Symbolen mit
  Tooltip machen und „Teilen“/„Code“ ins Menü „⋯“ verschieben. „Trainieren“ bleibt immer
  beschriftet.

#### H4 · Datei-Menü als Beispielkatalog (niedrig, S)
- **Was/Wo:** `b07-file-menu`: 19 Beispiele mit mehrzeiligen Texten in einem Dropdown.
- **Fix:** Dialog „Aus Beispiel beginnen“ mit Karten (Filter: Bilder, Tabellen, Text,
  klassisch).

### I. Bezahlen

#### I1 · Tarif und Verbrauch zu weit weg (mittel, S–M)
- **Was/Wo:** Verbrauch steht im Kontomenü („Free plan · 9.93 of 60 CPU min“), im Training-Panel
  (unten) und auf der Kontoseite in der Mitte („Plan & billing“ und „Usage & budget“ zeigen beide
  „Free plan“, `c01-account-full`). Upgrade-Hinweise (`billing/LimitNotice.tsx`) erscheinen erst,
  wenn eine Grenze erreicht ist.
- **Fix:** Verbrauchsbalken im Avatar-Menü und auf der Ergebnisseite („Dieses Training: 4,8
  CPU-Min. · noch 50 Min. diesen Monat“). „Tarif & Verbrauch“ als ein Abschnitt in den
  Einstellungen. Ab 80 % Verbrauch ein ruhiger Hinweis mit „Tarife vergleichen“.

#### I2 · CPU-Stunden sind abstrakt (mittel, S)
- **Was/Wo:** `c04-pricing-app-full`: „1 CPU hour per month“, „12 CPU hours“. Erklärt wird das
  erst unten in „Good to know“.
- **Fix:** Pro Tarif eine greifbare Zeile: „≈ 12 Trainings wie das MNIST-CNN“ (gleiche Schätzung
  wie im Training-Panel, `usage/CostEstimate.tsx`).

#### I3 · Kleinigkeiten auf der Preisseite (niedrig, S)
- **Was/Wo:** „Manage on your account page“ bricht in der schmalen Karte um. Die
  Vergleichstabelle hat ungleich breite Spalten. Die deutsche Seite nennt den Tarif „Free“.
- **Fix:** Kürzer („Im Konto verwalten“), `table-layout: fixed`, Tarifnamen übersetzbar.

### J. Barrierefreiheit (über das Gute hinaus)

#### J1 · Mini-Schrift auf der Fläche (mittel, M)
- **Was/Wo:** `LayerNode.module.css:149,166`: 10–11 px, mal Zoom (oft 0,5–0,7) ergibt effektiv
  5–7 px.
- **Fix:** Mindestzoom für `fitView` auf 0,75 und lieber scrollen. Knotentext mindestens 12 px.

#### J2 · Wichtige Aktionen nur als Symbol (mittel, S)
- **Was/Wo:** Handy: Trainieren (▷), Eigenschaften (Regler), Ebenen (Seitenleiste), Speichern
  (Diskette, Desktop). `aria-label` ist da, aber Sehende müssen raten (WCAG 2.5.3 erfüllt, die
  Verständlichkeit leidet trotzdem).
- **Fix:** Hauptaktionen immer mit Text, Symbol-Buttons nur für Allgemeinbekanntes (Schließen,
  Zoom, ⋯).

#### J3 · Autofokus auf Schließen (niedrig, S)
- **Was/Wo:** Der Drawer setzt den Fokus auf „Schließen“ (`TrainingDrawer.tsx`,
  `data-autofocus`). Beim Öffnen per Navigation ist ein kräftiger Ring sichtbar (`t0*`), und
  Enter schließt das Panel.
- **Fix:** Fokus auf den Titel (`tabIndex=-1`) oder auf das erste Feld.

---

## Quick Wins (Aufwand S, große Wirkung)

1. **„Trainieren“ wird die Hauptaktion im Editor**: gefüllt, auf dem Handy mit Text,
   Export sekundär, Text „bereit zum Training“ (`Toolbar.tsx:383–470`, `builder.ts:202–203`, DE
   entsprechend).
2. **Passenden Datensatz vorwählen** statt Demodaten, immer wenn keine eigene Wahl gespeichert
   ist (`settings.ts:1460`, Logik aus `BuilderPage.tsx:224–240` wiederverwenden). „Demodaten“
   umbenennen und nach hinten stellen.
3. **„Registrieren“ auf dem Handy zeigen** (`AppHeader.tsx:218`, `visibleFrom` entfernen; dafür
   „Anmelden“ ins ☰-Menü).
4. **Lauf und Netz zusammenhalten**: Drawer-Titel = Laufname. Gehört der Lauf zu einem anderen
   Netz, ein Hinweis „Dieses Training gehört zu ‚U-Net (Shapes)‘ – Netz laden“ (den Button „Load into
   editor“ gibt es schon).
5. **Werkzeugleiste nicht mehr abschneiden**: rechte Gruppe darf umbrechen, unter einer
   Containerbreite werden Sekundär-Buttons zu Symbolen (`Toolbar.tsx:234`).
6. **„Vorhersagen“ nach oben**: in der Lauf-Ansicht eine Aktionsleiste direkt unter der
   Zusammenfassung (Vorhersagen · Gewichte · ⋯), Löschen ins ⋯-Menü (`RunView.tsx:752–870`).
7. **Kontomenü entdoppeln und echte Links** (`AppHeader.tsx:270–302`).
8. **Eigenschaften: Einstellungen nach oben** (`builder/Inspector.tsx`).
9. **Pro Tarif „≈ N Trainings wie …“** auf der Preisseite.
10. **Badge-Standard `tt: 'none'`** und **Login-Fehler im Klartext**.

Die fünf wichtigsten davon sind 1, 2, 3, 4 und 6.

---

## Nächste Schritte

Den Zielzustand (App-Shell, Vorlagen, Komponentenregeln, Tokens, Glossar) und den Umbauplan in
PR-großen Schritten beschreibt `wireframe.md`. Eine Ansicht zum Durchblättern ist
`wireframe.html`.
