# Brick DNN · Konzept: Daten kennzeichnen (Labeling)

Wie teilweise oder gar nicht gekennzeichnete Daten in Brick DNN nutzbar werden: eine eingebaute
Ansicht zum Kennzeichnen, Vorschläge aus den eigenen Modellen und der Austausch mit
Labeling-Werkzeugen über Standardformate.

Stand: 12. Dezember 2026. **Nur Konzept, kein Code.** Alles hier kommt **nach dem Launch**
(13. Januar 2027, [`implementation-plan.md`](implementation-plan.md)); vor dem Launch ändert sich
dadurch nichts. Aussagen über den heutigen Stand nennen die Datei, aus der sie stammen. Die
Quellen zu fremden Werkzeugen und Verfahren stehen in Abschnitt 10, mit dem Hinweis, welche in
dieser Sitzung gelesen werden konnten.

---

## 0. Kurzfassung

**Empfehlung: Hybrid, mit dem Schwerpunkt auf „eingebaut“.** Brick DNN bekommt eine eigene,
schlanke Ansicht zum Kennzeichnen im Schritt ① Daten, für die drei Fälle, die das Training schon
kann: Zielwerte einer Tabelle, Klassen von Bildern, später Masken für die Segmentierung. Ein
fremdes Werkzeug (Label Studio, CVAT, Argilla, doccano) wird **nicht** mitbetrieben und nicht
eingebettet; stattdessen liest und schreibt Brick DNN deren Formate, damit schwere Fälle
(Rahmen, Video, große Teams) dort erledigt und hier trainiert werden können.

Gründe in einem Satz je Punkt:

- **Der Wert liegt in der Schleife, nicht im Malwerkzeug.** Kennzeichnen → trainieren → das
  Modell schlägt vor → bestätigen → wieder trainieren. Diese Schleife hat Brick DNN schon zu
  drei Vierteln (Training, Vorhersagen mit Wahrscheinlichkeiten, Datei-Vorhersage,
  Erklärungen); ein fremdes Werkzeug stünde daneben.
- **Der Server trägt kein zweites Produkt.** Die Seite läuft auf einem CX23 mit 2 vCPUs und
  4 GB, aufgeteilt auf Backend (1 GB) und Worker (1,8 GB)
  ([`deploy/server/README.md`](../../deploy/server/README.md)). Label Studio nennt 8 GB als
  Minimum, CVAT startet 18 Container.
- **Ein Konto, ein Tarif, ein Aussehen.** Zweite Anmeldung, zweite Nutzerdatenbank, Cookies,
  eigene Sprache und eigene Barrierefreiheit eines eingebetteten Werkzeugs widersprechen dem,
  was [`docs/privacy.md`](../privacy.md) („setzt keine Cookies, lädt nichts von anderen
  Servern“), [`wireframe.md`](wireframe.md) und [`docs/accessibility.md`](../accessibility.md)
  zusagen.
- **Kein fremdes Werkzeug deckt den häufigsten Fall ab:** eine Tabelle, in der bei einem Teil
  der Zeilen der Zielwert fehlt.

**MVP (Schritte L1–L3, zusammen etwa 4 Wochen):** von Hand kennzeichnen, ohne ML.

1. Tabellen: Zeilen ohne Zielwert in der Aufbereitung kennzeichnen statt sie zu verwerfen.
2. Bilder: ein ZIP mit unsortierten Bildern hochladen, Klassen anlegen, mit der Tastatur
   zuordnen, daraus einen Datensatz machen und trainieren.
3. Kennzeichnungen als CSV herunterladen.

**Phasen im Überblick** (Einzelheiten in Abschnitt 8):

| Phase | Inhalt | Schritte | Aufwand |
|---|---|---|---|
| A · Von Hand (MVP) | Datenmodell, Tabellen, Bilder, CSV-Export | L1–L4 | etwa 4–5 Wochen |
| B · Das Modell hilft | Vorschläge aus einem fertigen Training, unsichere zuerst, Vorschläge gesammelt übernehmen, MCP-Werkzeuge mit Freigaben | L5–L7 | etwa 4 Wochen |
| C · Mehr aus wenig | Gruppen (Clustering), Regeln, Fehlersuche in Kennzeichnungen, halbüberwachte Modelle | L8–L11 | etwa 4–5 Wochen |
| D · Masken | Masken-Editor für die Segmentierung, COCO-/Label-Studio-Austausch | L12–L13 | etwa 4 Wochen |
| E · Offen | Mehrere Personen an einer Kennzeichnung, vortrainierte Einbettungen | nach Entscheidung | – |

**ML-Verfahren, Reihenfolge:** zuerst Vorschläge aus dem eigenen fertigen Training und die
Reihenfolge „unsichere zuerst“ (kostet nur Vorhersagen, die es schon gibt); dann das gesammelte
Übernehmen sicherer Vorschläge (Pseudo-Labels, nur für Trainingszeilen); danach Gruppen, Regeln
und Fehlersuche. **Nicht** vorgesehen: selbstüberwachtes Vortraining und Zero-Shot-Modelle auf
dem eigenen Server (Abschnitt 4).

**Was Alexander entscheiden muss**, steht in Abschnitt 9.2 (acht Fragen, jede mit Vorschlag).

---

## 1. Ausgangslage: was Brick DNN heute mit unvollständigen Daten macht

| Fall | Heute | Quelle |
|---|---|---|
| Tabelle, Zielwert fehlt in einigen Zeilen | Die Bereitschaftsprüfung führt „fehlende Zielwerte“ unter „Muss behoben werden“; der angebotene Fix ist *Zeilen mit fehlenden Werten entfernen*. Die Zeilen sind damit für das Training verloren. | [`docs/data-preparation.md`](../data-preparation.md) („Readiness and sanity checks“), `backend/brickdnn/data/checks.py` |
| Tabelle ohne Zielspalte | Ohne Zielspalte kein Datensatz („No target“ ist ein Muss-Fehler). | ebenda |
| CSV direkt im Trainings-Panel | Eine Zeile mit leerem Ziel wird abgelehnt („the target (last column) is empty“). | `backend/brickdnn/training/datasets.py` (`inspect_csv`) |
| Bilder für Klassifikation | Nur ein ZIP mit einem Ordner je Klasse. Liegen die Bilder unsortiert im ZIP, wird es abgelehnt („The images must be sorted into one folder per class“); mindestens zwei Klassenordner. | `backend/brickdnn/training/datasets.py` (`inspect_image_folder`) |
| Bilder für Segmentierung | ZIP mit `images/` und `masks/`. Bilder ohne Maske werden ausgelassen und gezählt. **Der Maskenwert 255 heißt „ignorieren“**: solche Pixel zählen weder für den Verlust noch für die Metriken. Bis 32 Klassen, 20.000 Bilder. | [`docs/training.md`](../training.md) („Image segmentation“), `backend/brickdnn/training/segmentation.py` |
| Eigene Texte | Werden nicht trainiert: Textmodelle laufen nur auf den drei mitgelieferten, erzeugten Textdatensätzen; Freitext-Spalten einer Tabelle sind ein Muss-Fehler mit dem Fix *Spalten entfernen*. | [`docs/training.md`](../training.md) („Text classification“), [`docs/data-preparation.md`](../data-preparation.md) |
| Wo Daten hochgeladen werden | Tabellen im Schritt Daten (`/data`); Bild-ZIPs nur im Trainings-Panel (`accept=".csv,.zip"`). Datensatz-Arten: `csv`, `images`, `segmentation`. | `frontend/src/training/DataSourcePicker.tsx`, `backend/brick_dnn_core/models.py` (`Dataset.KINDS`) |
| Bilder eines Datensatzes im Browser ansehen | Geht nicht: es gibt keinen Endpunkt, der Bilder eines Datensatzes ausliefert (nur die acht Vorschaubilder eines Segmentierungs-Trainings). | `backend/brick_dnn_core/urls.py` |
| Vorhersagen auf neuen Daten | Tabellen: Formular, bis 300 eingefügte Zeilen, oder eine ganze CSV-Datei (bis 1 Mio. Zeilen, Free 10.000) mit Klasse oder den Wahrscheinlichkeiten aller Klassen; die Aufbereitung wird auf Rohzeilen angewendet. Bilder: einzeln im Browser, über API/MCP bis 8 Dateien je Aufruf. Segmentierung antwortet mit der Klassenkarte als PNG. Jede Vorhersage zählt als Rechenzeit, läuft höchstens 30 s, eine zur Zeit. | [`docs/training.md`](../training.md) („Predicting in the web app“, „Predicting a file“), [`docs/mcp.md`](../mcp.md) („Predictions“) |
| „Annotieren“ gibt es schon, aber für Trainings | Tags, Notiz und Stern an einem Training (`AnnotateDialog`). Das sind Notizen zu Trainings, keine Kennzeichnung von Daten. | `frontend/src/experiments/AnnotateDialog.tsx`, `TrainingRun.tags/note/starred` |
| Fehlersuche in Zielwerten | Die Bereitschaft meldet „widersprüchliche Zielwerte“ (gleiche Merkmale, andere Klasse) ohne Fix; die Erklärungen zeigen Validierungsbeispiele und markieren die Fehler des Modells. | [`docs/data-preparation.md`](../data-preparation.md), [`docs/explain.md`](../explain.md) („Which sample“) |
| Merkmale aus einem Netz | Hybride Netze lernen Merkmale mit neuronalen Schichten und passen darauf ein klassisches Modell an; `get_layer_activations` liefert die Ausgabe jeder Schicht für ein Beispiel. | [`docs/training.md`](../training.md) („Hybrid networks“), [`docs/mcp.md`](../mcp.md) |
| Gewichte weiterverwenden | Ein Training beginnt immer neu; ein Training von den Gewichten eines anderen aus fortzusetzen (Feinabstimmung) gibt es nicht. | [`docs/training.md`](../training.md) (keine Fundstelle zu „pretrained“, „fine-tune“, „resume“) |
| Gäste | Bauen im Editor; Daten und Training brauchen ein Konto. | [`docs/data-preparation.md`](../data-preparation.md) (Einleitung), `frontend/src/App.tsx` |

Drei Folgerungen:

1. **Teilweise gekennzeichnete Masken kann das Training schon** (Wert 255). Es fehlt nur ein
   Weg, solche Masken zu erzeugen.
2. **Vorschläge eines Modells sind fast da:** die Datei-Vorhersage liefert für jede Zeile die
   Wahrscheinlichkeiten aller Klassen, einschließlich der Aufbereitung der Rohzeilen. Für Bilder
   fehlt eine Vorhersage über einen ganzen Bestand.
3. **Für Bilder fehlt die Grundlage:** Bilder ohne Klasse annehmen, im Browser zeigen, eine
   Zuordnung speichern, die nicht der Ordnername ist.

---

## 2. Anwendungsfälle und Datenlagen

Wer Brick DNN nutzt (Lernende, Maker, kleine Teams), hat selten 100.000 Bilder und ein
Labeling-Team. Typisch sind ein paar hundert bis einige tausend Beispiele, eine Person, wenig
Zeit. Danach ist die Reihenfolge gewählt.

| # | Datenlage | Beispiel | Wert für die Zielgruppe | Aufwand in Brick DNN | Wann |
|---|---|---|---|---|---|
| 1 | **Tabelle, Zielwert fehlt teilweise** | 2.000 Kundenzeilen, bei 300 steht „gekündigt: ja/nein“ | hoch: der häufigste Fall bei kleinen Teams; heute werden die Zeilen verworfen | klein: Daten und Ansicht sind da, es fehlen Speicherort und Bedienung | Phase A |
| 2 | **Tabelle ohne Zielspalte** | Messreihen, die jemand erst bewerten muss | mittel | wie 1 (eine neue, leere Zielspalte anlegen) | Phase A |
| 3 | **Bilder ohne Klassen** | 600 Fotos von Bauteilen, gut/schlecht | hoch: für Lernende der anschaulichste Fall („mein eigener Datensatz“), für Maker der übliche | mittel bis groß: Upload, Vorschaubilder, Ansicht | Phase A |
| 4 | **Bilder, teils in Klassenordnern, teils lose** | ein alter Datensatz plus neue Aufnahmen | hoch, sobald 3 da ist | klein zusätzlich | Phase A |
| 5 | **Vorhandene Kennzeichnungen prüfen** | falsch einsortierte Bilder, Tippfehler in Klassen | hoch für die Modellgüte, und lehrreich | klein, wenn 1 und 3 stehen (dieselbe Ansicht, anderer Filter) | Phase A/C |
| 6 | **Segmentierung ohne oder mit teilweisen Masken** | Mikroskopbilder, bei denen nur einige Zellen umrandet sind | hoch für eine kleine Gruppe (Labor, Bildverarbeitung); die mitgelieferten „Cells“ zielen auf sie | groß: ein Malwerkzeug im Browser | Phase D |
| 7 | **Textspalte als Grundlage des Zielwerts** | Support-Tickets, Kategorie fehlt | mittel: der Text lässt sich beim Kennzeichnen der Tabellenzeile lesen, **trainiert wird er aber nicht** (Abschnitt 1) | keiner zusätzlich zu 1; echte Textklassifikation eigener Texte wäre ein eigenes Vorhaben | mit 1, ohne Text-Training |
| 8 | Rahmen (Objekterkennung), Video, Audio, Zeitreihen-Abschnitte, Texte mit Spannen (NER) | – | für Brick DNN keiner: es gibt kein Training dafür | – | nicht; dafür der Import aus Fremdwerkzeugen, soweit ein Training existiert |

Am wichtigsten sind **1 und 3**. Fall 1 kostet am wenigsten und hilft den meisten; Fall 3 ist
der, den man auf der Landing zeigen kann. Fall 6 ist fachlich reizvoll, aber der teuerste, und
kommt erst, wenn die Schleife für 1 und 3 trägt.

---

## 3. Selbst bauen oder einbinden

### 3.1 Die Kandidaten

Stand der Angaben: 12. Dezember 2026, von den GitHub-Seiten der Projekte (Abschnitt 10).

| | Label Studio | CVAT | Argilla | doccano |
|---|---|---|---|---|
| Lizenz | Apache-2.0 | MIT (Community; einzelne Serverless-Teile und FFmpeg mit eigenen Lizenzen) | Apache-2.0 | MIT |
| Pflege | aktiv: stabile Version 1.23.2, nächtliche Vorabversionen bis 11. Dezember | aktiv: Version 2.85.0 vom 9. Dezember | **keine neuen Funktionen mehr:** laut README sind die ursprünglichen Autoren zu anderen Projekten gewechselt, es gibt nur noch Fehlerbehebungen | Version 1.8.5 vom 11. Januar, seither 27 Commits; kleines Projekt |
| Datenarten | Bilder, Text, Audio, Video, Zeitreihen, HTML | Bilder und Video | Text, Daten für Sprachmodelle | nur Text (Klassifikation, Sequenzen, Seq2Seq) |
| Formate | Import JSON, CSV, TSV, ZIP; Export u. a. JSON, JSON-MIN, CSV, COCO, Pascal VOC, CoNLL (Konverter im SDK; Polygone nach COCO „experimentell“, RLE nicht) | über 20: CVAT-XML, COCO, YOLO, Pascal VOC, KITTI, MOT … | eigene Datensätze, Hugging-Face-Hub | JSONL, CSV u. ä. (nicht geprüft) |
| Betrieb | Django-Anwendung; SQLite oder PostgreSQL; Herstellerangabe: mindestens 8 GB RAM, 16 GB empfohlen | Standard-Compose mit **18 Diensten** (Server, 8 Worker, zwei Redis, PostgreSQL, Traefik, OPA, ClickHouse, Vector, Grafana, UI); Auto-Annotation zusätzlich über Nuclio | Server mit Suchindex; empfohlen wird der Betrieb in Hugging Face Spaces | eine Django-Anwendung |
| Anmeldung | eigene Konten; SSO (SAML/LDAP) nur in den Bezahlversionen | eigene Konten | eigene Konten bzw. Hugging-Face-Anmeldung | eigene Konten |
| ML-Hilfe | „ML backend“: ein eigener Dienst liefert Vorschläge und kann nachlernen | Auto-Annotation über Nuclio-Funktionen | Vorschläge über das SDK | Auto-Labeling über fremde Dienste |
| Passt zu Brick DNN | Bilder ja; Tabellen mit fehlendem Zielwert nur umständlich | nur Bilder; viel zu schwer | weder Bilder noch Tabellen | weder Bilder noch Tabellen |

### 3.2 Die drei Wege

**A · Fremdes Werkzeug mitbetreiben oder einbetten** (z. B. Label Studio als weiterer Container,
im Rahmen oder unter einer Subdomain).

- Speicher: der Server hat 4 GB, davon sind 3,4 GB verteilt
  ([`deploy/server/README.md`](../../deploy/server/README.md)). Ein weiterer Dienst mit
  8 GB Mindestangabe passt nicht; ein größerer Server nur dafür kostet jeden Monat, ob jemand
  kennzeichnet oder nicht.
- Anmeldung: Brick DNN meldet mit JWT im `localStorage` an und setzt keine Cookies
  ([`docs/privacy.md`](../privacy.md)). Ein eingebettetes Werkzeug bringt eigene Konten und
  Sitzungs-Cookies mit; eine gemeinsame Anmeldung (SSO) gibt es bei Label Studio nur gegen
  Bezahlung. Es blieben zwei Nutzerdatenbanken, die abgeglichen, exportiert und gelöscht werden
  müssen (Auskunft, Konto löschen, automatische Löschung).
- Sicherheits-Kopfzeilen: Die App-Seiten senden heute `frame-ancestors 'none'` und haben
  bewusst keine Skript- oder Rahmen-Richtlinie (`frontend/security-headers.conf`,
  `frontend/nginx.conf`); die Landing-Seiten haben eine strenge CSP. Ein Rahmen mit einem
  fremden Werkzeug wäre technisch möglich, verlangt aber dessen eigene Kopfzeilen
  (`X-Frame-Options`), einen weiteren Ursprung und die Pflege beider Regeln.
- Tarife und Grenzen: Speicher, Rechenzeit, Freigaben für Agenten und das Aktivitätsprotokoll
  greifen in einem fremden Werkzeug nicht.
- Aussehen, Sprache, Barrierefreiheit: Das Wireframe („eine Hauptaktion pro Ansicht“, „Sie“,
  Glossar) und die Zusage WCAG 2.2 AA lassen sich für fremde Oberflächen nicht halten.
- Die Schleife: Vorschläge müssten über einen zusätzlichen „ML backend“-Dienst kommen, der
  Brick DNNs Modelle anspricht; Exporte müssten zurück in Datensätze übersetzt werden. Das ist
  die eigentliche Arbeit, und sie fiele trotzdem an.

**B · Alles selbst bauen**, bis hin zu Rahmen, Video, Polygonen mit Kurven, Rollen und
Übereinstimmungsmaßen. Das ist ein eigenes Produkt; CVAT und Label Studio haben dafür Jahre und
Teams gebraucht. Brick DNN trainiert diese Aufgaben gar nicht.

**C · Hybrid.** Eingebaut wird genau das, was Brick DNN trainieren kann und was eine Person an
einem Abend schafft: ein Zielwert je Zeile, eine Klasse je Bild, später eine Maske je Bild mit
Pinsel und Polygon. Für alles Schwerere gibt es Austauschformate in beide Richtungen.

### 3.3 Empfehlung

**Weg C.** Der eingebaute Teil ist klein, weil er nichts können muss, was Brick DNN nicht
trainiert, und er nutzt, was da ist: Tabelle und Schritte der Aufbereitung, Datensätze,
Vorhersagen, Rechenzeit-Budgets, Freigaben, Projekte zum Teilen. Der Austausch hält die Tür zu
den großen Werkzeugen offen, ohne sie zu betreiben:

| Richtung | Format | Wofür | Phase |
|---|---|---|---|
| hinein und hinaus | **CSV** `datei_oder_zeilenschlüssel, wert, quelle, zustand, sicherheit` | Tabellen und Bildklassen; lesbar in jeder Tabellenkalkulation | A |
| hinaus | **ZIP mit Klassenordnern** bzw. `images/` + `masks/` + `classes.txt` | das Format, das Brick DNN und die meisten Trainingsskripte lesen | A (Klassen), D (Masken) |
| hinein und hinaus | **Label-Studio-JSON** (Klassifikation: `choices`; Masken: Pinsel/Polygon) | bei Label Studio weiterarbeiten oder von dort kommen | B (Klassen), D (Masken) |
| hinein | **COCO-JSON** (Segmentierung als Polygone) → Masken-PNG | Export aus CVAT und Label Studio | D |
| hinaus | **COCO-JSON** | Weitergabe an andere Trainingsumgebungen | D, nur wenn gefragt |

Rahmen (YOLO, Pascal VOC) bleiben draußen, solange es kein Training für Objekterkennung gibt.

---

## 4. Ungelabelte Daten mit ML nutzbar machen

Maßstab: Rechnen darf es nur, was auf 1,5 CPU-Kernen und 1,8 GB im Worker läuft, und was ein
Free-Konto mit 1 CPU-Stunde im Monat und 15 CPU-Minuten je Training noch bezahlen kann
([`docs/training.md`](../training.md), „Plans and limits“). Alles zählt als Rechenzeit wie
heute Trainings und Vorhersagen.

| Verfahren | Was es tut | Passt zu Brick DNN? | Kosten | Urteil |
|---|---|---|---|---|
| **Vorschläge aus einem fertigen Training** | Das eigene Modell sagt die offenen Zeilen oder Bilder vorher; die Klasse mit ihrer Wahrscheinlichkeit erscheint als Vorschlag | sehr gut: Tabellen über die Datei-Vorhersage (mit allen Klassenwahrscheinlichkeiten und der Aufbereitung der Rohzeilen), Bilder über eine neue Sammel-Vorhersage, Masken über die Klassenkarte der Segmentierung | wie Vorhersagen; ein kleines CNN schafft auf einem Kern einige hundert kleine Bilder je Sekunde, ein U-Net deutlich weniger (vor dem Bau messen) | **zuerst** (L5) |
| **Aktives Lernen: unsichere zuerst** | Offene Einträge nach Unsicherheit ordnen (kleinster Abstand der zwei wahrscheinlichsten Klassen) | sehr gut: fällt aus derselben Vorhersage ab, kein eigenes Rechnen | keine zusätzlichen | **zuerst**, mit L5 |
| … mit Vielfalt | Nicht 50 fast gleiche unsichere Bilder hintereinander: je vorhergesagter Klasse abwechseln; später über Gruppen (siehe unten) | gut | keine bzw. die der Gruppen | einfache Form mit L5, die bessere mit L8 |
| **Pseudo-Labels / Self-Training** | Vorschläge über einer Schwelle (z. B. 95 %) gesammelt übernehmen und damit neu trainieren | gut, als **sichtbarer, umkehrbarer** Schritt: die Quelle bleibt „Modell“, sie gehen nur in die Trainingszeilen, nie in Validierung und Test | ein weiteres Training | **früh** (L6), mit den Schutzregeln aus 6.4 |
| **scikit-learn `SelfTrainingClassifier`** | wie oben, automatisch in Runden um ein klassisches Modell | gut: klassische Modelle sind Bausteine; es braucht einen Datensatz, der offene Zeilen mitführt | mehrere Anpassungen des Modells | Phase C (L11) |
| **scikit-learn `LabelSpreading` / `LabelPropagation`** | Zielwerte breiten sich über ähnliche Zeilen aus | für kleine Tabellen: mit RBF-Kern entsteht eine dichte n×n-Matrix (bei 10.000 Zeilen 800 MB), mit kNN-Kern eine dünne. Nur `LabelSpreading` (verträgt Rauschen), nur kNN, Obergrenze für Zeilen | gering bei wenigen tausend Zeilen | Phase C (L11), zusammen mit Self-Training |
| **Gruppen (Clustering) zum Sammel-Kennzeichnen** | Ähnliche Bilder oder Zeilen als Raster zeigen; eine Klasse für die ganze Gruppe, Ausreißer abwählen | gut. Einbettungen kommen zuerst aus dem **eigenen** Netz (Ausgabe der vorletzten Schicht, wie bei hybriden Netzen), bei kleinen Graustufenbildern genügen verkleinerte Pixel mit PCA; Tabellen nutzen ihre aufbereiteten Merkmale. k-Means aus scikit-learn | gering (Sekunden bis wenige Minuten) | Phase C (L8) |
| **Regeln (schwache Aufsicht)** | „Wenn `plan = free` und `tage_seit_login > 90`, dann *gekündigt*“ | gut für Tabellen: die Bedingungen von *Zeilen filtern* gibt es schon. Regeln sind eine Quelle von Vorschlägen mit Reihenfolge; Widersprüche werden gezeigt. Kein gelerntes „Label model“ wie bei Snorkel (das Projekt wird laut README nicht mehr weiterentwickelt) | praktisch keine | Phase C (L9) |
| **Fehlersuche in Kennzeichnungen** | Einträge zeigen, bei denen ein Modell der gesetzten Klasse deutlich widerspricht (Vorhersagen aus Kreuzvalidierung), plus die schon gemeldeten widersprüchlichen Zeilen | gut: dieselbe Ansicht mit einem anderen Filter; die Idee stammt aus „confident learning“ (cleanlab, Apache-2.0), lässt sich in einfacher Form ohne die Bibliothek bauen | ein kreuzvalidiertes Training | Phase C (L10) |
| **Ein KI-Assistent des Nutzers kennzeichnet (MCP)** | Der verbundene Assistent liest Zeilen oder Vorschaubilder und schreibt Vorschläge | sehr gut: MCP, Budgets, Freigaben und Protokoll sind da. Das ist Brick DNNs Antwort auf „Zero-Shot“, ohne ein großes Modell selbst zu betreiben | keine Rechenzeit auf dem Server; die Daten gehen zum Anbieter des Assistenten | Phase B (L7) |
| **Selbstüberwachtes Vortraining / Autoencoder, dann Feinabstimmung** | Erst auf ungelabelten Daten Merkmale lernen, dann mit wenigen Labels fertig trainieren | schlecht: Es gibt kein Fortsetzen von Gewichten (Abschnitt 1); Vortraining braucht viele Epochen, die das CPU-Budget nicht hergeben; bei wenigen hundert Beispielen ist der Gewinn unsicher | hoch | **nicht.** Höchstens später ein Beispielnetz „Autoencoder“ als Lernstoff, ohne Bezug zum Kennzeichnen |
| **Zero-Shot mit vortrainierten Modellen auf dem Server** (CLIP, SAM) | Klassen aus Text, Masken per Klick | schlecht auf diesem Server: CLIP ViT-B/32 und SAM 2 „tiny“ (38,9 Mio. Parameter) brauchen je Bild spürbar CPU-Zeit und mehrere hundert MB Speicher neben einem laufenden Training. Lizenzen: CLIP-Code MIT, die Model Card schränkt den Einsatz aber ein (vor einer Entscheidung lesen); MobileCLIP-Gewichte stehen unter Apples Forschungsbedingungen und scheiden für einen bezahlten Dienst aus; SAM 2 ist Apache-2.0 | hoch, dazu ein Abbild, das um die Gewichte wächst | **nicht jetzt.** Wieder ansehen, wenn es einen größeren Worker gibt ([`docs/scaling.md`](../scaling.md)) |
| **Vortrainierte Einbettungen nur für Gruppen** (DINOv2 ViT-S/14, 21 Mio. Parameter, Apache-2.0) | Bessere Gruppen für Fotos, bevor es ein eigenes Modell gibt | möglich: einmal je Bild rechnen, Ergebnis speichern. Wäre das erste fremde, vortrainierte Modell im Produkt | mittel; Bilder je Sekunde auf dem Worker vor einer Entscheidung messen | **offen** (Phase E, Frage 6 in 9.2) |

Zusammengefasst: **zuerst** Vorschläge aus dem eigenen Training mit „unsichere zuerst“, dann
Pseudo-Labels als bewusster Schritt und der Assistent über MCP; **danach** Gruppen, Regeln,
Fehlersuche, halbüberwachte Modelle; **gar nicht** selbstüberwachtes Vortraining und große
Zero-Shot-Modelle auf dem eigenen Server.

Der Lerneffekt gehört zum Produkt: Die Ansicht sagt, woher ein Vorschlag kommt („aus ‚Training
3‘, 62 %“), und die Ergebnisseite zeigt nach dem nächsten Training, was die zusätzlichen
Kennzeichnungen gebracht haben. So sieht man die Schleife arbeiten.

---

## 5. Einbettung ins Produkt

### 5.1 Wo es lebt

Kennzeichnen gehört zu **Schritt ① Daten**. Die Schritt-Leiste bleibt bei vier Schritten
([`wireframe.md`](wireframe.md) 1.1); ein fünfter Schritt würde den Weg für alle verlängern, die
fertige Daten haben.

- **Tabellen:** keine neue Seite. In der Aufbereitung (`/data/:prepId`) bekommt die Ansicht
  „Daten“ den Filter „Ohne Zielwert“ und ein Panel zum Kennzeichnen (5.4). Die Kennzeichnungen
  wirken über einen Schritt der Aufbereitung (6.3), sind also in der Schrittliste sichtbar wie
  jede andere Entscheidung.
- **Bilder und Masken:** eine neue Ansicht in der Editor-Vorlage (Wireframe 2.3), Adresse
  `/data/labels/:id`. In der linken Spalte der Datenseite („Aufbereitungen und Tabellen“) kommt
  eine dritte Gruppe „Bilder“ dazu. Damit lassen sich Bilder erstmals im Schritt Daten hochladen
  und ansehen; der Upload im Trainings-Panel bleibt.
- **Die Schleife von Ergebnisse zurück zu Daten:** Auf der Ergebnisseite (`/runs/:id`) kommt
  eine Sekundär-Aktion **„Offene Daten vorschlagen“** dazu (nur wenn zum Datensatz des Trainings
  offene Einträge gehören). Sie startet die Vorschläge und öffnet die Kennzeichnen-Ansicht mit
  dem Filter „Vorschläge“. Die Hauptaktion der Ergebnisseite bleibt „Vorhersagen“.
- **Bereitschaft:** Der Muss-Fehler „fehlende Zielwerte“ bekommt einen zweiten Fix neben
  *Zeilen entfernen*: **„Zeilen kennzeichnen“**.
- **Schritt-Leiste:** unverändert. Der Zustand von „Daten“ bleibt ✓, sobald Daten gewählt sind;
  eine Zahl offener Einträge steht in der Ansicht, nicht im Kopf.

### 5.2 Hauptaktion pro Ansicht

Ergänzung zur Tabelle in Wireframe 3:

| Ansicht | Hauptaktion (gefüllt) | Sekundär | Wenn blockiert |
|---|---|---|---|
| Daten (Kennzeichnen, Bilder) | Mit diesen Daten trainieren | Vorschläge holen, Exportieren, ⋯ (Klassen bearbeiten, Bilder hinzufügen, Löschen) | „Klassen anlegen“, solange es keine zwei Klassen gibt; danach deaktiviert mit Grund („Noch 12 je Klasse kennzeichnen“), bis die Mindestzahl erreicht ist |
| Daten (Aufbereitung, mit offenen Zielwerten) | Mit diesen Daten trainieren (wie heute) | – | wie heute; der Fix „Zeilen kennzeichnen“ steht in der Bereitschaft |

Die Klassen-Knöpfe und „Übernehmen“ sind **keine** Hauptaktionen: Sie sind Auswahl-Chips
(`light`-Variante, Wireframe 4.1) und werden in erster Linie mit der Tastatur bedient. So bleibt
es bei einem gefüllten Button je Ansicht.

### 5.3 Wireframe: Bilder kennzeichnen

Desktop 1280 (Editor-Vorlage: schwebende Karten links und rechts, Werkzeugleiste in einer
Zeile):

```
┌ App-Shell ─────────────────────────────────────── ① Daten aktiv ─────────────────────────┐
├─────────────┬───────────────────────────────────────────────────────┬────────────────────┤
│ Bauteile    │ 132 von 500 bestätigt · 41 Vorschläge   [Vorschläge holen] [Export ▾] [⋯]   │
│ 500 Bilder  │                                        [▷ Mit diesen Daten trainieren]      │
│ ─────────── │───────────────────────────────────────────────────────│ Klassen            │
│ Offen   327 │                                                       │ 1  gut         71  │
│ Vorschl. 41 │              ┌────────────────────────┐               │ 2  Kratzer     58  │
│ Bestät. 132 │              │                        │               │ 3  Delle        3  │
│ Übersp.   0 │              │         Bild           │               │ + Klasse           │
│ ─────────── │              │                        │               │ ────────────────── │
│ Reihenfolge │              └────────────────────────┘               │ Vorschlag          │
│ (•) Unsichere│          IMG_0412.jpg · 14 von 327                   │ Kratzer · 62 %     │
│     zuerst  │      (1 gut)  (2 Kratzer)  (3 Delle)                  │ aus „Training 3“   │
│ ( ) Dateiname│     ← zurück   → weiter   S überspringen             │ ⏎ übernehmen       │
│ ─────────── │                                                       │ ────────────────── │
│ [Einzeln|Raster]                                                    │ ▸ Hinweise zu den  │
│ 230 px      │                                                       │   Klassen   330 px │
└─────────────┴───────────────────────────────────────────────────────┴────────────────────┘
```

- **Links** (230 px): Name, Zähler je Zustand als Filter (ein Klick filtert), Reihenfolge,
  Umschalter Einzeln/Raster als Segment (Ansichten desselben Panels, Wireframe 4.7).
- **Mitte:** das Bild so groß wie möglich, darunter Dateiname und Position, die Klassen als
  Chips mit Ziffer, eine Zeile mit den drei wichtigsten Kürzeln.
- **Rechts** (330 px): Klassen mit Anzahl (anlegen, umbenennen, zusammenlegen), der Vorschlag
  mit Quelle und Sicherheit, eingeklappt die Hinweise zu den Klassen (ein Freitext, den auch ein
  Assistent liest).
- **Raster:** Kacheln mit Vorschaubildern, Mehrfachauswahl (Klick, Umschalt+Klick, Pfeiltasten
  mit Leertaste), eine Ziffer kennzeichnet die Auswahl. Das ist die Ansicht für Gruppen (L8) und
  für „Vorschläge je Klasse durchsehen“.
- Unter `lg` wird das rechte Panel zum Drawer, unter `md` das linke (wie im Editor).

Telefon 390:

```
┌──────────────────────────────┐
│ ▣  Small CNN ▾        ?  (A) │
├──────────────────────────────┤
│ Bauteile · 132/500    Offen ▾│  Zustand + Filter (Bottom-Sheet)
├──────────────────────────────┤
│ ┌──────────────────────────┐ │
│ │                          │ │
│ │           Bild           │ │
│ │                          │ │
│ └──────────────────────────┘ │
│ Vorschlag: Kratzer · 62 %    │
│ ┌────────┐┌────────┐┌──────┐ │  Klassen-Chips, 48 px hoch,
│ │  gut   ││Kratzer ││Delle │ │  umbrechend; ab 7 Klassen eine
│ └────────┘└────────┘└──────┘ │  Liste im Bottom-Sheet
│  ‹ zurück   Überspringen   › │
├──────────────────────────────┤
│ [▷ Mit diesen Daten trainieren] ⋯ │  ActionBar
├──────────────────────────────┤
│ Daten  Netz  Training  Ergebn.│
└──────────────────────────────┘
```

Auf dem Telefon ist Kennzeichnen mit dem Daumen der eigentliche Anwendungsfall (ein Tipp je
Bild); Klassen verwalten und Exporte liegen im ⋯.

> **Umgesetzt mit einem Dock:** Klassen, Vorschlag und Navigation liegen fest am unteren Rand, die
> Hauptaktion steht oben neben ⋯ statt in der `ActionBar`. Es gilt die Telefon-Ansicht in
> [`wireframe.md`](wireframe.md) („Bilder kennzeichnen“, Punkt „Telefon“).

### 5.4 Wireframe: Tabellenzeilen kennzeichnen

In der Aufbereitung, Ansicht „Daten“ mit dem Filter „Ohne Zielwert“. Rechts neben der Tabelle
(Desktop) steht die gewählte Zeile als Formular; auf dem Telefon öffnet sie im Vollbild, mit der
Liste der Zeilen im Bottom-Sheet:

```
│ Daten  Analyse  Bereitschaft⁴ │ Filter: [Ohne Zielwert 1.700 ▾]            │ Zeile 412          │
│──────────────────────────────────────────────────────────────────────────│ plan      free     │
│ id    plan   tage_seit_login  tickets  nachricht            gekündigt     │ tage_…    118      │
│ 411   pro    3                0        „Danke, läuft“       nein          │ tickets   2        │
│▸412   free   118              2        „Wie kündige ich …“  –  ja? 81 %   │ nachricht          │
│ 413   free   2                0        –                    –             │ „Wie kündige ich   │
│ …                                                                        │  mein Konto?“      │
│                                                                          │ ────────────────── │
│                                                                          │ gekündigt          │
│                                                                          │ (1 ja) (2 nein)    │
│                                                                          │ Vorschlag ja · 81 %│
│                                                                          │ ↑↓ Zeile  ⏎ übern. │
```

- Die Tabelle bleibt die Tabelle; in der Zielspalte stehen offene Zellen als „–“, Vorschläge
  gedämpft mit „?“ und Sicherheit.
- Das Formular zeigt lange Texte ganz (der Grund, warum eine Textspalte beim Kennzeichnen
  nützt, auch wenn sie nicht trainiert wird).
- Klassifikation: Chips mit Ziffern. Regression: ein Zahlenfeld, Enter bestätigt und geht
  weiter.
- Eine neue Klasse entsteht durch Eintippen eines neuen Werts; die Prüfung „Schreibweisen einer
  Klasse“ der Bereitschaft fängt Tippfehler wie heute.

### 5.5 Masken (Phase D, nur skizziert)

Dieselbe Ansicht; in der Mitte das Bild mit der Maske darüber (Deckkraft einstellbar), rechts
die Klassen als Farben mit Namen. Werkzeuge: Pinsel, Radierer, Füllen, Polygon (Punkte setzen,
schließen), Rückgängig. Nicht bemalte Pixel bleiben **offen** und werden als Wert 255
gespeichert; das Training übergeht sie schon heute (Abschnitt 1). Damit sind ein paar Striche
je Klasse („Kritzeln“) bereits eine trainierbare Maske, und ein Vorschlag des U-Net lässt sich
übernehmen und ausbessern. Ohne Zoom und ohne Ebenen; Eingabe höchstens in der Bildgröße, die
das Netz sieht (bis 512 × 512). Auf dem Telefon nur Ansehen und Bestätigen von Vorschlägen.

### 5.6 Tastatur

Kennzeichnen ist Tastaturarbeit. Die Kürzel gelten nur, solange der Fokus im Arbeitsbereich
liegt (nicht in Feldern), lassen sich abschalten und stehen im Hilfe-Menü unter
„Tastenkürzel“ (im Wireframe 1.1 vorgesehen, noch nicht gebaut).

| Taste | Wirkung |
|---|---|
| `1`–`9`, `0` | Klasse 1–10 setzen und zum nächsten Eintrag |
| `/` | Klasse suchen (bei mehr als zehn Klassen), Enter setzt |
| `Enter` oder Leertaste | Vorschlag übernehmen und weiter (im Raster: Auswahl umschalten mit Leertaste) |
| `→` / `←` (auch `J` / `K`) | nächster / voriger Eintrag, ohne zu ändern |
| `S` | überspringen (bleibt offen, rutscht ans Ende) |
| `Entf` | Kennzeichnung entfernen |
| `Strg+Z` / `Strg+Umschalt+Z` | rückgängig / wiederholen (die letzten 50 Schritte der Sitzung) |
| `G` | Einzeln ↔ Raster |
| `?` | Kürzel zeigen |

Gespeichert wird nach jedem Eintrag von selbst (Wireframe 4.6), mit dem Speicher-Status der
Werkzeugleiste („Gespeichert“).

### 5.7 Barrierefreiheit

- **Tabellen** lassen sich vollständig mit Tastatur und Screenreader kennzeichnen (Formular mit
  beschrifteten Feldern, Auswahl als `radiogroup`).
- **Bilder:** Die Bedienung ist vollständig per Tastatur möglich; nach jeder Aktion sagt eine
  Live-Region, was geschah („Bild 14 von 327: Kratzer gesetzt“). Der Alternativtext ist der
  Dateiname; den Inhalt eines unbekannten Bilds kann die App nicht beschreiben. Das ist eine
  Grenze der Aufgabe selbst und gehört als bekannte Einschränkung in die Erklärung zur
  Barrierefreiheit.
- **Kürzel aus einem Zeichen** (WCAG 2.1.4): nur bei Fokus im Arbeitsbereich aktiv und
  abschaltbar.
- **Zielgröße** (2.5.8): Chips mindestens 24 px, auf dem Telefon 48 px.
- **Nicht nur Farbe** (1.4.1): Klassen tragen immer Namen und Ziffer; Zustände nutzen
  `StatusLabel` mit Wort. Masken: zusätzlich Umrisslinie und ein Umschalter „nur Umrisse“.
- **Ziehen** (2.5.7): Auswahl im Raster geht auch ohne Ziehen; das Polygon setzt Punkte durch
  Klicks bzw. Pfeiltasten mit Enter. Der Pinsel hat keinen gleichwertigen Ersatz ohne Zeiger;
  das Polygon ist der dokumentierte andere Weg.
- **Weniger Bewegung:** kein Gleiten zwischen Einträgen.
- Tests: axe und Tastaturtests wie für den Editor (`src/a11y`, `BuilderKeyboard.test.tsx`).

### 5.8 Wörter (Vorschlag für das Glossar, Wireframe 6.1)

Das Glossar schließt „Label“ für die Zielspalte heute aus, und „Tags“ heißen die Marken an
Trainings. Vorschlag: im Deutschen **das konkrete Ding nennen** (Zielwert, Klasse, Maske) und
für die Tätigkeit ein deutsches Verb.

| Begriff (DE) | EN | Bedeutung | Nicht verwenden |
|---|---|---|---|
| **kennzeichnen** (Substantiv: **Kennzeichnung**) | label (labeling) | einem Eintrag seinen Zielwert, seine Klasse oder Maske geben; die Ansicht heißt „Kennzeichnen“ | „labeln“, „annotieren“ (belegt durch Tags und Notizen an Trainings), „beschriften“, „taggen“ |
| **Zielwert** | target value | der Wert der Zielspalte in einer Zeile | „Label“ |
| **Klasse** | class | bei Bildern und bei Klassifikation in Tabellen | „Label“, „Kategorie“ (ist ein Spaltentyp) |
| **Maske** | mask | die Klasse jedes Pixels | „Annotation“ |
| **offen** | unlabeled | noch ohne Zielwert, Klasse oder Maske („327 offen“, „Ohne Zielwert“ als Filter der Tabelle) | „ungelabelt“, „unbeschriftet“ |
| **Vorschlag** | suggestion | Wert aus Modell, Regel, Import oder Assistent, noch nicht bestätigt | „Pseudo-Label“ (nur in der Anleitung als Fachwort erklärt), „Vorhersage“ (bleibt die Antwort auf neue Daten) |
| **bestätigt** | confirmed | von einem Menschen gesetzt oder übernommen | „geprüft“, „verifiziert“ |
| **übersprungen** | skipped | zurückgestellt | – |
| **Quelle** | source | Mensch, Modell („Training 3“), Regel, Import, Assistent | „Herkunft“ |
| **Sicherheit** | confidence | Wahrscheinlichkeit der vorgeschlagenen Klasse | „Konfidenz“ |
| **Bilder** (Gruppe im Schritt Daten) | Images | ein Bestand von Bildern mit seinen Kennzeichnungen | „Label-Set“, „Projekt“ (belegt) |
| **Vorschläge holen** | Get suggestions | die Aktion | „Auto-Labeling“ |

„Labeling“ als Suchwort darf einmal in Anleitung und Landing stehen („Daten kennzeichnen
(Labeling)“), nicht in der Oberfläche. Der Test auf verbotene Wörter (`i18n.test.tsx`) nimmt
„labeln“, „gelabelt“ und „annotier“ für `locales/de` auf.

---

## 6. Datenmodell und API

### 6.1 Grundsätze

- **Quelldaten bleiben unverändert.** Eine importierte Tabelle und hochgeladene Bilder sind
  heute unveränderlich; Kennzeichnungen liegen daneben und werden beim Erzeugen des Datensatzes
  angewendet.
- **Eine Zeile je Eintrag, nur für gekennzeichnete Einträge.** Eine Tabelle mit 2 Mio. Zeilen
  erzeugt keine 2 Mio. Datenbankzeilen, sondern so viele, wie Zielwerte gesetzt oder
  vorgeschlagen wurden.
- **Quelle und Zustand sind getrennt.** Ein Modellvorschlag, den ein Mensch bestätigt, behält
  seine Quelle („Modell“) und bekommt den Zustand „bestätigt“; so lässt sich später messen, wie
  oft Vorschläge stimmten.
- **Bilder werden nicht kopiert.** Ein Datensatz aus gekennzeichneten Bildern ist eine kleine
  Zuordnungsdatei über denselben Bilddateien. Das zählt, weil Speicher knapp ist (Free 0,5 GB).

### 6.2 Modelle (Skizze, `backend/brick_dnn_core/models.py`)

```text
LabelSet                      ein Bestand mit seinen Kennzeichnungen
  owner            FK User
  name             Char(120)
  kind             table | images | segmentation
  prep             FK DataPrep, null      (kind = table: die Aufbereitung, deren Ziel gekennzeichnet wird)
  key_column       Char, blank            (kind = table: ID-Spalte; leer = Zeilennummer der Tabelle)
  classes          JSON [{id, name, color, key}]   (Reihenfolge = Ziffern; bei Masken id = Pixelwert)
  guidelines       Text                   (Hinweise zu den Klassen, auch für Assistenten)
  n_items          BigInt                 (Bilder; bei Tabellen die Zeilen der Tabelle)
  size_bytes       BigInt                 (Bilder, Vorschaubilder, Masken)
  version          PositiveInt            (zählt bei jeder Änderung hoch; Teil des Fingerabdrucks)
  projects         M2M Project            (Mitglieder dürfen sehen, Bearbeiter kennzeichnen)
  created_at, updated_at, last_used_at

Label                         höchstens eine Zeile je Eintrag eines LabelSet
  label_set        FK LabelSet
  item             Char(255)              (Bild: Pfad im Bestand; Tabelle: Wert der ID-Spalte oder Zeilennummer)
  value            Char(255), null        (Klasse oder Zielwert als Text; Regression als Zahlentext; Maske: null)
  state            suggested | confirmed | skipped
  source           human | model | rule | import | agent
  confidence       Float, null            (nur bei Vorschlägen)
  run              FK TrainingRun, null   (Quelle Modell: aus welchem Training)
  origin           Char(120), blank       (Regel-id, Dateiname des Imports, Name des Tokens oder der App)
  suggested_value  Char(255), null        (was vorgeschlagen war, falls der Mensch etwas anderes setzte)
  updated_by       FK User, null
  updated_at
  unique (label_set, item); Index (label_set, state)
```

Dateien (`BRICKDNN_DATA_DIR/training/labelsets/<id>/`): `images/` (die hochgeladenen Bilder),
`thumbs/` (Vorschaubilder, längste Seite 256 px, mit Pillow beim Upload erzeugt), `masks/`
(Paletten-PNG je Bild, 255 = offen, genau das Format, das `segmentation.py` liest),
`classes.txt`.

Bewusst **nicht** im ersten Wurf: ein Änderungsprotokoll je Kennzeichnung, mehrere
Kennzeichnungen je Eintrag von verschiedenen Personen, Rollen (Phase E).

### 6.3 Tabellen: Kennzeichnungen als Schritt der Aufbereitung

Ein neuer Schritt **„Kennzeichnungen übernehmen“** (`apply_labels`, Gruppe „Zielspalte & Ausgleich“,
läuft vor der Aufteilung wie *Untypische Zeilen entfernen*) schreibt die Zielwerte des
`LabelSet` in die Zielspalte, bevor die Zeilen aufgeteilt werden. Das Muster gibt es schon: Der
Schritt *Zeilen entfernen* wählt von Hand gepickte Zeilen über die Werte einer ID-Spalte oder
über Zeilennummern (`backend/brickdnn/data/steps/row_structure.py`, `DropRows`).

- Einstellung „Verwenden“: nur bestätigte (Standard) oder auch Vorschläge ab einer Sicherheit.
- Der Schritt meldet wie jeder andere, was er tat („412 Zielwerte gesetzt: 380 bestätigt,
  32 Vorschläge ab 95 %. 1.288 Zeilen bleiben offen.“).
- Offene Zeilen fallen danach wie heute unter „fehlende Zielwerte“; der Fix *Zeilen entfernen*
  nimmt sie aus dem Datensatz, im `LabelSet` bleiben sie für die nächste Runde.
- Der Fingerabdruck des Exports (`data_service.export_fingerprint`) nimmt `LabelSet.version`
  auf, so wie heute die Version jeder gelesenen Tabelle. Unveränderte Kennzeichnungen erzeugen
  also keinen zweiten Datensatz.
- Rezept und Python-Skript: Das Rezept nennt den Schritt; die Zielwerte liegen als
  `labels.csv` daneben (Datensatz-Ordner, Rezept-Export), und das Skript liest diese Datei.
  Für Vorhersagen auf neuen Zeilen spielt der Schritt keine Rolle (das Ziel wird dort ohnehin
  ignoriert).

### 6.4 Vom Bestand zum Datensatz, und was ins Training darf

„Mit diesen Daten trainieren“ erzeugt wie bei der Aufbereitung einen `Dataset` und öffnet das
Trainings-Panel.

- **Bilder:** `Dataset(kind="images")` mit einer Zuordnungsdatei `labels.csv`
  (`pfad, klasse, quelle, zustand`) und einem Verweis auf den Bildordner des `LabelSet`.
  `list_image_files` liest die Zuordnung, wenn sie da ist, sonst wie heute die Ordner. Jeder
  Export ist damit ein kleiner, unveränderlicher Stand (Version); die Bilder liegen einmal.
  Solange ein Datensatz auf einen Bestand verweist, lässt der sich nicht löschen (wie eine
  Tabelle, die eine Aufbereitung nutzt: `on_delete=RESTRICT`).
- **Masken:** `Dataset(kind="segmentation")` über `images/` und `masks/` des Bestands; Bilder
  ohne jede Kennzeichnung bleiben draußen (wie heute Bilder ohne Maske).
- **`Dataset.info`** bekommt die Zahlen je Quelle und Zustand; die Ergebnisseite nennt sie
  („Trainiert mit 1.200 bestätigten und 3.400 vorgeschlagenen Kennzeichnungen“).

Schutzregeln, fest eingebaut:

1. **Validierung und Test enthalten nur bestätigte Kennzeichnungen.** Vorschläge gehen
   ausschließlich in die Trainingszeilen. Sonst misst sich ein Modell an den eigenen
   Vermutungen.
2. **Vorschläge im Training sind eine Einstellung beim Export**, standardmäßig aus, mit Schwelle
   und der Zahl, die dazukäme.
3. **Vorschläge überschreiben nie Bestätigtes.** Ein neuer Vorschlagslauf ersetzt nur alte
   Vorschläge.
4. **Ein Modell schlägt nichts für Einträge vor, aus denen es seine eigenen Vorschläge gelernt
   hat, ohne das zu sagen:** Die Ansicht zeigt bei jedem Vorschlag das Training, und ob dieses
   mit Vorschlägen trainiert wurde.
5. **Mindestzahlen** vor dem Export wie bisher (mindestens zwei Klassen; die Bereitschaft warnt
   unter 5 Trainingszeilen je Klasse).

### 6.5 REST-API (Skizze, unter `/api/labeling/`)

| Methode | Pfad | Zweck |
|---|---|---|
| GET / POST | `sets/` | Bestände auflisten; anlegen (Bild-ZIP hochladen, oder `{prep_id}` für eine Tabelle) |
| GET / PATCH / DELETE | `sets/<id>/` | Name, Klassen, Hinweise, Zähler je Zustand; löschen |
| POST | `sets/<id>/files/` | weitere Bilder hinzufügen (ZIP oder einzelne Dateien) |
| GET | `sets/<id>/items/?state=&order=uncertain\|name&class=&cursor=` | eine Seite Einträge mit Kennzeichnung, Vorschlag und einer kurzlebigen, signierten Adresse des Vorschaubilds |
| PUT | `sets/<id>/labels/` | bis 500 Kennzeichnungen setzen, bestätigen, überspringen oder entfernen; antwortet mit den neuen Zählern |
| GET / PUT | `sets/<id>/items/<item>/mask/` | Maske eines Bilds als PNG lesen und schreiben |
| POST | `sets/<id>/suggest/` | Vorschläge holen: `{run_id}` (Modell), später `{method: "groups"\|"rules"}`; läuft als Auftrag, antwortet mit dessen Zustand |
| POST | `sets/<id>/export/` | Datensatz erzeugen (`include_suggestions`, `min_confidence`); unverändert: der vorhandene (`reused`) |
| GET | `sets/<id>/download/?format=csv\|folders\|label-studio\|coco` | Kennzeichnungen bzw. Bilder mit Kennzeichnungen herunterladen |
| POST | `sets/<id>/import/` | Kennzeichnungen aus CSV, Label-Studio-JSON oder COCO übernehmen (Quelle „Import“) |

Vorschaubilder brauchen signierte Adressen, weil ein `<img>` keinen Anmelde-Kopf mitschickt;
signierte, kurzlebige Links gibt es schon für Gewichte (`backend/brick_dnn_core/downloads.py`).
Die Bilder kommen vom eigenen Ursprung, an den Sicherheits-Kopfzeilen ändert sich nichts.

**Vorschläge als Auftrag:** Eine Vorhersage darf heute 30 s dauern und läuft im Backend. Ein
Vorschlagslauf über tausende Bilder gehört in die Trainings-Warteschlange des Workers, mit der
niedrigsten Priorität, einem eigenen Limit an CPU-Minuten und Abrechnung als Vorhersage
(`UsageRecord`). Für Tabellen lässt sich der Prozess der Datei-Vorhersage wiederverwenden
(`backend/brickdnn/training/predict_file.py`: liest in Blöcken, wendet die Aufbereitung an,
schreibt alle Klassenwahrscheinlichkeiten).

### 6.6 MCP-Werkzeuge und Freigaben

| Werkzeug | Zugriff | Braucht Freigabe | Was es tut |
|---|---|---|---|
| `list_label_sets`, `get_label_set` | lesen | – | Bestände, Klassen, Hinweise, Zähler |
| `get_label_items` | lesen | – | eine Seite Einträge: Tabellenzeilen als Werte; Bilder als Vorschaubilder, höchstens 8 je Aufruf (wie `predict` mit Bilddateien) |
| `propose_labels` | voll | nein | bis 500 **Vorschläge** schreiben (Quelle „Assistent“, mit Sicherheit und kurzer Begründung); überschreibt nie Bestätigtes |
| `suggest_labels` | voll | über die Trainings-Schwelle (geschätzte CPU-Minuten) | Vorschläge aus einem Training holen |
| `confirm_labels` | voll | **ja** (neue Kategorie „Kennzeichnen“) | Vorschläge gesammelt bestätigen oder Klassen umbenennen und zusammenlegen |
| `export_labeled_dataset` | voll | wie `export_training_dataset`; Teilen in einem Projekt fällt unter „Veröffentlichen“ | Datensatz erzeugen |
| `delete_label_set` | voll | Kategorie „Löschen“ | Bestand löschen |

- **Ein Assistent schlägt vor, ein Mensch bestätigt.** Das ist die Grundregel; `confirm_labels`
  fragt deshalb standardmäßig, wie heute Veröffentlichen
  ([`docs/mcp.md`](../mcp.md), „Approvals“; `ApprovalRule` bekäme ein Feld `labeling`).
  Entschieden wird wie bisher nur mit Website-Anmeldung unter „Agenten-Aktivität“.
- **Was ein Assistent gut kennzeichnen kann:** Tabellenzeilen, deren Zielwert aus Text oder
  wenigen Merkmalen folgt (Ticket-Kategorie, Stimmung); Bilder, wenn der Assistent Bilder lesen
  kann, in kleinen Portionen; Regeln und Klassenhinweise vorschlagen; Widersprüche erklären.
  **Nicht:** Masken, und nichts, wofür Fachwissen nötig ist, das nicht in den Hinweisen steht.
- **Protokoll:** Jeder Aufruf steht wie heute in der Agenten-Aktivität, mit Zahlen statt
  Inhalten.
- **Datenweg:** Mit `get_label_items` gehen Zeilen oder Bilder an den Anbieter des Assistenten.
  Für Tabellen ist das heute schon so (`get_dataset`); für Bilder ist es neu und gehört in die
  Beschreibung des Werkzeugs, auf die Seite „API & Agenten“ und in die Datenschutzerklärung.

---

## 7. Tarife, Grenzen, Datenschutz, Aufbewahrung

### 7.1 Kosten

- **Speicher** ist der Engpass, nicht Rechenzeit. Bilder, Vorschaubilder (etwa 10 KB je Bild)
  und Masken zählen zum Speicher des Kontos wie Datensätze; Kennzeichnungen in der Datenbank
  zählen nicht. 0,5 GB (Free) reichen für etwa 5.000 Fotos zu 100 KB oder weit mehr kleine
  Bilder. Weil Datensätze die Bilder nicht kopieren (6.4), verdoppelt Kennzeichnen den Bedarf
  nicht.
- **Von Hand kennzeichnen** kostet den Server praktisch nichts (kleine Anfragen, Vorschaubilder
  aus dem Dateisystem).
- **Vorschläge** kosten Rechenzeit wie Vorhersagen und gehen vom Monatskontingent ab; der
  Dialog nennt vorher eine Schätzung, wie die Trainingsprüfung.
- **Gruppen, Regeln, Fehlersuche** kosten Sekunden bis Minuten bzw. ein Training.

### 7.2 Welcher Tarif bekommt was (Vorschlag)

Leitlinie wie in [`docs/billing.md`](../billing.md): Was den Betreiber nichts kostet, ist frei;
begrenzt wird über Speicher, Rechenzeit und wenige benannte Grenzen
(`budgets.check_plan_limit`).

| | Free | Starter | Plus | Pro |
|---|---|---|---|---|
| Von Hand kennzeichnen (Tabellen, Bilder, Masken), Import/Export | ja | ja | ja | ja |
| Speicher (unverändert) | 0,5 GB | 3 GB | 10 GB | 25 GB |
| Vorschläge aus einem Training: Einträge je Lauf (`label_suggest_items`) | 2.000 | 20.000 | 100.000 | 200.000 |
| Gruppen, Regeln, Fehlersuche | ja, im Rechenzeit-Kontingent | ja | ja | ja |
| Assistenten (MCP) | ja, wie die Web-App | ja | ja | ja |
| Gemeinsam kennzeichnen (Phase E) | über `collaborators` wie beim Netz: 1 | 3 | mehr | mehr |

Kein eigener Bezahl-Schalter für das Kennzeichnen an sich: Es bringt Leute zum Trainieren, und
dort liegen die Grenzen, die zum nächsten Tarif führen. Auf der Preisseite genügt eine Zeile.

### 7.3 Datenschutz

Keine Rechtsberatung; die Punkte gehören in die Durchsicht der Rechtstexte
([`docs/privacy.md`](../privacy.md), `deploy/legal/`).

- **Bilder können Personen zeigen**, auch Gesundheitsdaten (Röntgen, Haut, Mikroskopie mit
  Patientenbezug). Bild-Uploads gibt es schon (Klassenordner, Masken); neu ist, dass sie im
  Browser gezeigt und in Vorschaubildern gespeichert werden. Folgen: ein Satz im Upload-Dialog
  („Laden Sie nur Bilder hoch, die Sie verwenden dürfen“), die Vorschaubilder in der Tabelle
  „Was wird gespeichert“, EXIF-Daten (Ort, Gerät) beim Erzeugen der Vorschaubilder entfernen.
- **Wer kennzeichnet, ist ein personenbezogenes Datum** (`updated_by`). Es gehört in den
  Datenexport des Kontos und wird beim Löschen des Kontos entfernt; Kennzeichnungen an Beständen
  anderer bleiben, ohne Namen (wie heute die Versionen fremder Netze).
- **Geteilte Bestände** folgen den Projekten: Mitglieder sehen die Bilder. Der Teilen-Dialog
  sagt das, wie heute bei Aufbereitungen („mit ihrer Datendatei“).
- **Assistenten:** siehe 6.6; Bilder verlassen den Server nur, wenn der Nutzer einen
  Assistenten verbunden hat und dieser sie abruft.
- **Kleine Teams mit Kundendaten** fragen nach einem Vertrag zur Auftragsverarbeitung. Das ist
  keine Frage des Kennzeichnens allein, wird damit aber dringlicher (Frage 8 in 9.2).
- **Nichts Neues von fremden Servern:** keine Schriften, Modelle oder Skripte von außen; die
  Zusage „lädt nichts von anderen Servern“ bleibt.

### 7.4 Aufbewahrung und Löschen

- Bestände folgen `BRICKDNN_DELETE_UNUSED_UPLOADS_DAYS` (auf brickdnn.com 180 Tage,
  `deploy/sites/brickdnn.com/settings.env`). „Genutzt“ heißt: geöffnet, gekennzeichnet,
  exportiert oder für Vorschläge gelesen. `retention.py` und `purge_old_data` bekommen die neue
  Art.
- **Kennzeichnen ist Handarbeit, und die geht beim Löschen verloren.** Vorschlag: vor dem
  automatischen Löschen eines Bestands mit mindestens 100 bestätigten Kennzeichnungen eine
  E-Mail 14 Tage vorher (die Warn-Mails für Konten gibt es schon), und der CSV-Download der
  Kennzeichnungen ist immer einen Klick entfernt.
- Löschen durch den Nutzer: Bestand mit Bildern, Vorschaubildern, Masken und Kennzeichnungen;
  nicht, solange ein Datensatz darauf verweist (6.4). Konto löschen nimmt alles mit.
- Datenexport des Kontos: `label_sets.json` mit den Kennzeichnungen; die Bilder im Rahmen von
  `BRICKDNN_EXPORT_MAX_FILES_MB` wie andere Uploads.
- Sicherungen: Kennzeichnungen liegen in der Datenbank und sind damit in ihrer Sicherung; die
  Bilder folgen den Regeln der Dateien (`backups.py`).

### 7.5 Gast-Demo

Gäste haben heute keine Daten und kein Training; daran ändert das Kennzeichnen nichts. **Keine
interaktive Demo für Gäste.** Stattdessen:

- **Für Konten:** ein mitgelieferter Übungsbestand ohne Klassen (z. B. 300 Bilder aus „Shapes“
  als ganze Bilder mit einer Form, auf dem Server erzeugt wie Shapes und Cells, kostet keinen
  Speicher des Kontos). Daran lässt sich die ganze Schleife in zehn Minuten durchspielen:
  40 kennzeichnen, trainieren, Vorschläge holen, bestätigen. Das ist zugleich der Stoff für eine
  Anleitung.
- **Für Gäste:** ein Bild und ein kurzer Absatz auf der Landing, sobald Phase B steht.

---

## 8. Phasenplan

Alles nach dem Launch, einsortiert hinter oder zwischen die Schritte 13–17 des Umsetzungsplans.
Größen: **S** bis 2 Tage, **M** etwa 1 Woche, **L** etwa 2 Wochen. Jeder Schritt ist ein PR mit
Tests; UI-Schritte bringen Vorher/Nachher-Bilder (390 px und 1280 px, EN und DE) und ziehen das
Wireframe im selben PR nach (`CLAUDE.md`): Abschnitt 1.4 (Route), 3 (Hauptaktion), 6.1 (Glossar)
und ein neuer Unterabschnitt zu 2.3 für die Kennzeichnen-Ansicht.

### Phase A · Von Hand (MVP = L1–L3)

| # | PR | Umfang | Größe | Schaltet frei |
|---|---|---|---|---|
| L1 | Datenmodell und API | `LabelSet`, `Label`, REST unter `/api/labeling/` (anlegen, Einträge, Kennzeichnungen setzen), Speicher-Zählung, Aufbewahrung, Datenexport und Konto löschen, Doku `docs/labeling.md`, Glossar im Wireframe. Ohne Oberfläche | M | alles Weitere |
| L2 | Tabellen kennzeichnen | Filter „Ohne Zielwert“, Zeilen-Formular mit Tastatur, Schritt „Kennzeichnungen übernehmen“ mit Fingerabdruck, Bereitschafts-Fix „Zeilen kennzeichnen“, neue leere Zielspalte anlegen | M | Fälle 1, 2, 7: Zeilen ohne Zielwert werden nutzbar |
| L3 | Bilder kennzeichnen | Upload unsortierter Bilder (und Öffnen eines Klassenordner-Datensatzes), Vorschaubilder mit signierten Adressen, Ansicht `/data/labels/:id` mit Einzeln und Raster, Tastatur, Klassen verwalten, Export als Datensatz über `labels.csv`, Gruppe „Bilder“ im Schritt Daten | L | Fälle 3, 4, 5: eigene Bilder ohne Vorarbeit trainieren |
| L4 | Austausch, einfach | Kennzeichnungen als CSV hinein und hinaus, ZIP mit Klassenordnern hinaus, Übungsbestand für Konten, Anleitung | S–M | Arbeit sichern und mitnehmen; die Schleife zum Ausprobieren |

### Phase B · Das Modell hilft

| # | PR | Umfang | Größe | Schaltet frei |
|---|---|---|---|---|
| L5 | Vorschläge aus einem Training | Auftrag in der Warteschlange (Tabellen über die Datei-Vorhersage, Bilder über eine Sammel-Vorhersage), Vorschläge mit Sicherheit in der Ansicht, Reihenfolge „Unsichere zuerst“ mit Wechsel der Klassen, „Offene Daten vorschlagen“ auf der Ergebnisseite, Schätzung und Tarifgrenze `label_suggest_items` | L | die Schleife Ergebnisse → Daten; Kennzeichnen wird mit jedem Training schneller |
| L6 | Vorschläge gesammelt nutzen | „Vorschläge ab … % übernehmen“ im Raster je Klasse, Export-Einstellung „Vorschläge ins Training“, Schutzregeln aus 6.4, Zahlen je Quelle in `Dataset.info` und auf der Ergebnisseite | M | Pseudo-Labels, nachvollziehbar |
| L7 | Assistenten | MCP-Werkzeuge aus 6.6, Freigabe-Kategorie „Kennzeichnen“, Aktivitätsprotokoll, Label-Studio-JSON für Klassen hinein und hinaus | M | ein Assistent kennzeichnet vor; Austausch mit Label Studio |

### Phase C · Mehr aus wenig

| # | PR | Umfang | Größe | Schaltet frei |
|---|---|---|---|---|
| L8 | Gruppen | Einbettungen aus dem eigenen Netz (bzw. Pixel mit PCA, aufbereitete Merkmale), k-Means, Raster je Gruppe mit Sammel-Kennzeichnung, Reihenfolge „Vielfalt“ | M–L | hunderte Bilder mit wenigen Entscheidungen |
| L9 | Regeln für Tabellen | Bedingungen wie *Zeilen filtern* → Zielwert als Vorschlag, Reihenfolge, Anzeige von Abdeckung und Widersprüchen | M | schwache Aufsicht ohne Rechenzeit |
| L10 | Fehlersuche | Filter „Modell widerspricht“ aus kreuzvalidierten Vorhersagen, die widersprüchlichen Zeilen der Bereitschaft als Liste zum Kennzeichnen | M | bessere Daten statt mehr Daten |
| L11 | Halbüberwachte Modelle | Datensätze führen offene Zeilen mit; `SelfTrainingClassifier` als Hülle um klassische Modelle und `LabelSpreading` (kNN, Zeilengrenze) als Bausteine | M | lernen mit offenen Zeilen, auch als Lernstoff |

### Phase D · Masken

| # | PR | Umfang | Größe | Schaltet frei |
|---|---|---|---|---|
| L12 | Masken-Editor | Pinsel, Radierer, Füllen, Polygon, Rückgängig, offene Pixel als 255, Vorschlag des U-Net übernehmen und ausbessern, Export als Segmentierungs-Datensatz | L (eher 3 Wochen) | Fall 6: Segmentierung ohne fertige Masken |
| L13 | Austausch für Masken | COCO-Polygone hinein, Label-Studio-JSON (Pinsel, Polygon) hinein und hinaus, ZIP `images/` + `masks/` hinaus | M | Masken aus CVAT und Label Studio trainieren |

### Phase E · Nach Entscheidung

Gemeinsam kennzeichnen (Zuweisen, zweite Meinung, Übereinstimmung); vortrainierte Einbettungen
für Gruppen; Klick-Masken mit einem Segmentierungsmodell auf einem größeren Worker.

**Reihenfolge-Hinweis:** L2 allein ist schon nützlich und klein; wenn nach dem Launch wenig Zeit
ist, sind L1 + L2 ein sinnvoller erster Halt (etwa 2 Wochen), L3 der zweite.

---

## 9. Risiken und offene Fragen

### 9.1 Risiken

| Risiko | Folge | Gegenmittel |
|---|---|---|
| **Umfang wächst** („nur noch Rahmen, nur noch Zoom“) | aus einer Ansicht wird ein zweites Produkt | Regel: eingebaut wird nur, was Brick DNN trainiert; alles andere ist Import |
| **Modelle bestätigen sich selbst** (Pseudo-Labels) | gute Zahlen, schlechtes Modell | Schutzregeln 6.4: Validierung und Test nur aus Bestätigtem, Quelle immer sichtbar, Vorschläge im Training standardmäßig aus |
| **Speicher** durch Bild-Uploads | volle Platte auf einem kleinen Server | Datensätze kopieren keine Bilder; Kontingente greifen beim Upload; Vorschaubilder klein |
| **Vorschlagsläufe bremsen Trainings** | längere Wartezeiten | eigene, niedrigste Priorität in der Warteschlange, Grenze je Lauf, Schätzung vorher |
| **Verlorene Handarbeit** durch automatisches Löschen | Ärger, Vertrauensverlust | Warn-Mail und CSV-Download (7.4) |
| **Masken-Editor** ist die teuerste Oberfläche und für Tastatur und Telefon schwach | viel Aufwand für eine kleine Gruppe | erst Phase D; vorher prüfen, ob Import aus Label Studio/CVAT (L13) schon genügt |
| **Rechtliches bei Bildern** (Personen, Gesundheit) | Anfragen, Löschpflichten | Hinweis beim Upload, EXIF entfernen, Rechtstexte nachziehen, AV-Vertrag klären |
| **Assistent kennzeichnet falsch und viel** | viele schlechte Vorschläge | nur Vorschläge, Bestätigen mit Freigabe, Stichprobe im Raster vor dem Übernehmen |
| **Zweite Sorte „Datensatz“** (Zuordnungsdatei statt Ordner) | Sonderfälle in Training, Erklärungen, Export, Hugging-Face-Veröffentlichung | in L3 an einer Stelle lesen (`list_image_files`), Tests mit beiden Formen |

### 9.2 Fragen an Alexander

1. **Hybrid wie empfohlen?** Eingebaut für Tabellen, Bildklassen und später Masken; fremde
   Werkzeuge nur über Formate, keines wird mitbetrieben. *Vorschlag: ja.*
2. **Erster Halt:** L1 + L2 (nur Tabellen, etwa 2 Wochen) oder gleich das ganze MVP mit
   Bildern (L1–L3, etwa 4 Wochen)? *Vorschlag: das ganze MVP; Bilder sind das, was man zeigen
   kann.*
3. **Wo in der Reihenfolge nach dem Launch?** Vor oder nach „Training als Wizard“ (13) und
   „Telefon-Editor“ (16)? *Vorschlag: nach 13, vor 16; L5 nutzt die Ergebnisseite aus
   Schritt 10.*
4. **Wörter:** „kennzeichnen / offen / Vorschlag / bestätigt“ wie in 5.8, oder doch
   „Label / labeln“, weil es alle so sagen? *Vorschlag: 5.8, mit „(Labeling)“ einmal in
   Anleitung und Landing.*
5. **Masken:** bauen (L12, etwa 3 Wochen) oder zunächst nur importieren (L13)? *Vorschlag:
   erst L13 und abwarten, ob jemand nach dem Editor fragt.*
6. **Vortrainierte Modelle im Produkt?** Bisher baut und trainiert man alles selbst. Ein
   mitgeliefertes Einbettungsmodell (DINOv2 ViT-S, Apache-2.0) würde Gruppen für Fotos deutlich
   verbessern, wäre aber ein Bruch mit diesem Grundsatz und macht das Abbild größer. *Vorschlag:
   vorerst nein; nach L8 mit Zahlen neu entscheiden.*
7. **Tarife:** Kennzeichnen von Hand auf allen Tarifen frei, begrenzt nur über Speicher,
   Rechenzeit und `label_suggest_items` (2.000 / 20.000 / 100.000 / 200.000)? *Vorschlag: ja.*
8. **Datenschutz:** Warn-Mail vor dem automatischen Löschen von Beständen (7.4), und ein
   Vertrag zur Auftragsverarbeitung als Vorlage für Team-Kunden, bevor Bilder beworben werden?
   *Vorschlag: beides ja; den Vertrag vor Phase B klären.*

---

## 10. Quellen

In dieser Sitzung gelesen (12. Dezember 2026):

- Label Studio: [Repository](https://github.com/HumanSignal/label-studio) (Lizenz, Datenarten,
  Import, SQLite/PostgreSQL, ML-Backend), [Releases](https://github.com/HumanSignal/label-studio/releases)
  (1.23.2, nächtliche Vorabversionen), [Konverter im SDK](https://github.com/HumanSignal/label-studio-sdk/tree/master/src/label_studio_sdk/converter)
  (Exportformate).
- CVAT: [Repository](https://github.com/cvat-ai/cvat) (Lizenz, Formate, Nuclio),
  [Releases](https://github.com/cvat-ai/cvat/releases) (2.85.0),
  [`docker-compose.yml`](https://github.com/cvat-ai/cvat/blob/develop/docker-compose.yml)
  (18 Dienste).
- Argilla: [Repository](https://github.com/argilla-io/argilla) (Lizenz; Hinweis im README, dass
  keine neuen Funktionen mehr kommen).
- doccano: [Repository](https://github.com/doccano/doccano) (Lizenz, Aufgaben),
  [Version 1.8.5](https://github.com/doccano/doccano/releases/tag/v1.8.5).
- cleanlab: [Repository](https://github.com/cleanlab/cleanlab) (Apache-2.0).
- Snorkel: [Repository](https://github.com/snorkel-team/snorkel) (Apache-2.0; Hinweis, dass das
  Team sich auf Snorkel Flow konzentriert).
- Modelle: [CLIP](https://github.com/openai/CLIP) (Code MIT),
  [MobileCLIP](https://github.com/apple/ml-mobileclip) (Code MIT, Gewichte „Apple ML Research
  Model TOU“), [DINOv2](https://github.com/facebookresearch/dinov2) (Apache-2.0, ViT-S/14 mit
  21 Mio. Parametern), [SAM 2](https://github.com/facebookresearch/sam2) (Apache-2.0,
  kleinstes Modell 38,9 Mio.).

Nur über eine Websuche gefunden bzw. aus dieser Sitzung nicht erreichbar; **vor einer
Entscheidung nachlesen:**

- Label Studio, Systemanforderungen (8 GB Minimum, 16 GB empfohlen) und SSO nur in den
  Bezahlversionen: [Installationsanleitung](https://labelstud.io/guide/install.html),
  [Vergleich der Versionen](https://labelstud.io/guide/label_studio_compare),
  [Exportformate](https://labelstud.io/guide/export.html) (dort auch die Pinsel-Exporte als PNG
  und NumPy, hier nicht geprüft).
- CVAT, Installation und Anforderungen:
  [Anleitung](https://docs.cvat.ai/docs/administration/community/basics/installation/).
- scikit-learn, halbüberwachtes Lernen (`SelfTrainingClassifier`, `LabelPropagation`,
  `LabelSpreading`; offene Zeilen tragen das Ziel −1; RBF-Kern dicht, kNN-Kern dünn):
  [Benutzerhandbuch](https://scikit-learn.org/stable/modules/semi_supervised.html). Die Angaben
  dazu in Abschnitt 4 stammen aus dem Gedächtnis.
- CLIP, Einschränkungen des Einsatzes:
  [Model Card](https://github.com/openai/CLIP/blob/main/model-card.md) (nicht gelesen).
- Die Jahreszahlen der genannten Versionen zeigt GitHub nicht an; bei doccano 1.8.5
  („11. Januar“) ist das Jahr offen.

Die Rechenzeiten in Abschnitt 4 (Bilder je Sekunde, Speicherbedarf vortrainierter Modelle) sind
Schätzungen, keine Messungen auf dem Server.
