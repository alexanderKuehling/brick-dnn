/**
 * Die Seite für KI-Agenten (/de/agents/): Brick DNN mit Claude und anderen MCP-Clients. Jedes
 * Werkzeug, jede Voreinstellung und jede Grenze hier steht in docs/mcp.md; die Preise kommen
 * aus site.ts.
 */
import { MCP_URL, PLANS, REPOSITORY_URL, SEMESTER_PASS } from '../site.ts';
import type { AgentsPageContent } from './types.ts';

const starter = PLANS.find((plan) => plan.key === SEMESTER_PASS.plan)!;
const free = PLANS.find((plan) => plan.price === 0)!;

export const agentsDe: AgentsPageContent = {
  title: 'Deep Learning für KI-Agenten – MCP-Server für Claude | Brick DNN',
  description:
    'Über den MCP-Server von Brick DNN bauen, prüfen und trainieren Claude und andere KI-Agenten Deep-Learning-Modelle in der Schweiz, mit Freigaben und Budgets.',
  kicker: 'MCP-Server',
  h1: 'Eine Deep-Learning-Umgebung für KI-Agenten',
  lead: 'Claude und andere MCP-Clients entwerfen, prüfen, trainieren und vergleichen neuronale Netze in Brick DNN. Sie legen das Budget fest, geben frei, was wichtig ist, und behalten lesbaren PyTorch-Code.',
  primary: 'Kostenloses Konto anlegen',
  secondary: 'Agenten verbinden',
  steps: {
    title: 'So funktioniert es',
    items: [
      {
        title: 'Agenten verbinden',
        html: 'Fügen Sie Brick DNN in Claude als Connector hinzu, oder geben Sie einem anderen MCP-Client ein API-Token. Beim Erlauben legen Sie fest, ob der Agent Änderungen vornehmen oder nur lesen darf.',
      },
      {
        title: 'Der Agent entwirft ein Netz',
        html: 'Er schlägt Layer-Typen und Beispiele nach (<code>list_layer_types</code>, <code>list_examples</code>) und schreibt das Netz als Graph aus Bausteinen. Klassische Modelle wie Gradient Boosting, SVMs und Gaußprozesse entstehen genauso.',
      },
      {
        title: 'analyze_network erklärt Shape-Fehler',
        html: 'Es bestimmt für jeden Layer die Ausgabeform und die Zahl der Parameter. Passen zwei Layer nicht zusammen, nennt der Fehler den Layer und die beteiligten Formen. Der Agent korrigiert den Graphen und prüft erneut, statt zu raten.',
      },
      {
        title: 'check_training findet, was nicht zu den Daten passt',
        html: 'Vor einem Training vergleicht es das Netz mit dem Datensatz. Unterscheiden sich nur der Input oder der letzte Layer, etwa 10 Ausgaben bei 3 Klassen, liefert es die Korrektur gleich mit. Außerdem schätzt es die Rechenzeit und sagt, ob die Budgets das Training erlauben.',
      },
      {
        title: 'Training auf dem Server, im Rahmen eines Budgets',
        html: '<code>start_training</code> trainiert auf dem Server von Brick DNN in der Schweiz. Der Agent verfolgt das Training mit <code>get_training_run</code>. Ist das Budget erreicht, hält das Training von selbst an und behält seine Gewichte.',
      },
      {
        title: 'Vergleichen, exportieren, veröffentlichen',
        html: '<code>list_training_runs</code> zeigt die Trainings mit ihren Metriken, sodass der Agent Ihnen sagen kann, welcher besser war. Sie bekommen lesbaren PyTorch- oder scikit-learn-Code (<code>generate_pytorch_code</code>), die trainierten Gewichte oder ein Modell-Repository auf dem Hugging Face Hub.',
      },
    ],
  },
  image: {
    id: 'agent-activity',
    alt: 'Die Seite „Agenten-Aktivität“: die Aufrufe eines KI-Assistenten über den MCP-Server mit einem API-Token, etwa Code erzeugen, ein Training abrufen und ein Netz speichern, jeweils mit Ergebnis und Dauer.',
    caption:
      'Agenten-Aktivität: jeder Aufruf eines verbundenen Agenten, mit dem, was er berührt hat, und dem Ergebnis.',
  },
  connect: {
    title: 'Agenten verbinden',
    intro: `Der MCP-Server von brickdnn.com ist unter <code>${MCP_URL}</code> erreichbar (Streamable HTTP). Sie brauchen ein Konto bei Brick DNN; der Agent meldet sich damit an.`,
    ways: [
      {
        title: 'Claude (Web, Desktop und Mobil)',
        html: 'Öffnen Sie <strong>Einstellungen → Connectors → Eigenen Connector hinzufügen</strong> und fügen Sie die Adresse ein. Claude öffnet dann Brick DNN im Browser: Melden Sie sich an, prüfen Sie, welche App fragt, wählen Sie vollen Zugriff oder nur Lesen und erlauben Sie den Zugriff.',
        snippet: { label: 'Adresse des MCP-Servers', code: MCP_URL },
      },
      {
        title: 'Claude Code',
        html: 'Den Server einmal hinzufügen:',
        snippet: {
          label: 'Befehl für Claude Code',
          code: `claude mcp add --transport http brick-dnn ${MCP_URL}`,
        },
        after: 'Danach in Claude Code <code>/mcp</code> eingeben und im Browser anmelden.',
      },
      {
        title: 'Claude Code, nur für Tabellen',
        html: 'Um eine Spalte einer CSV- oder Excel-Datei vorherzusagen, braucht der Agent ein einziges Werkzeug, <code>train_table</code>. Diese Adresse zeigt nur, was dazugehört. So kostet jeder Schritt des Gesprächs weniger Tokens:',
        snippet: {
          label: 'Befehl für Claude Code, nur für Tabellen',
          code: `claude mcp add --transport http brick-dnn "${MCP_URL}?tools=tables"`,
        },
        after: `In der Dokumentation (englisch) steht ein <a href="${REPOSITORY_URL}/blob/main/docs/mcp.md#a-section-for-your-claudemd">kurzer Abschnitt für die <code>CLAUDE.md</code></a> Ihres Projekts.`,
      },
      {
        title: 'Andere MCP-Clients, mit einem API-Token',
        html: 'Öffnen Sie in Brick DNN das Kontomenü → <strong>API & Agenten</strong> und erstellen Sie ein Token mit vollem Zugriff oder nur Lesen und mit einer Laufzeit. Es wird nur einmal angezeigt. Clients, die entfernte Server mit Headern unterstützen, verwenden:',
        snippet: {
          label: 'Konfiguration des MCP-Clients',
          code: JSON.stringify(
            {
              mcpServers: {
                'brick-dnn': {
                  type: 'http',
                  url: MCP_URL,
                  headers: { Authorization: 'Bearer <YOUR_TOKEN>' },
                },
              },
            },
            null,
            2
          ),
        },
        after: `Verbundene Apps und Tokens stehen in den Einstellungen unter „API & Agenten“. Trennen oder Widerrufen beendet ihren Zugriff sofort. Die <a href="${REPOSITORY_URL}/blob/main/docs/mcp.md">MCP-Dokumentation</a> (englisch) listet alle Werkzeuge.`,
      },
    ],
  },
  prompts: {
    title: 'Was Sie fragen können',
    intro: 'Drei Aufträge und was der Agent daraus macht.',
    items: [
      {
        prompt:
          'Bau ein kleines CNN für Fashion-MNIST, sorg dafür, dass die Formen passen, und trainier es zehn Epochen lang.',
        html: 'Er beginnt mit dem passendsten Beispiel, passt die Layer an und ruft <code>analyze_network</code> auf, bis alle Formen stimmen. <code>check_training</code> liefert die geschätzte Rechenzeit. Liegt sie unter Ihrer Freigabegrenze, startet das Training sofort, sonst wartet der Agent auf Ihre Freigabe. Nach dem Training berichtet er die Genauigkeit je Epoche.',
      },
      {
        prompt:
          'Hier ist kunden.csv. Sag die Spalte gekuendigt vorher und prüf, ob Gradient Boosting besser ist als ein kleines MLP.',
        html: 'In Claude Code genügt ein Aufruf von <code>train_table</code>: Er liefert einen Befehl, der die Datei hochlädt, fehlende Werte füllt, Textspalten kodiert, beide Modelle auf derselben Aufteilung trainiert und einen fertigen Bericht schreibt. In der Claude-App geht der Agent dieselben Schritte einzeln, beginnend mit <code>import_data</code>.',
      },
      {
        prompt: 'Veröffentliche das beste Training als privates Repository auf Hugging Face.',
        html: '<code>publish_to_huggingface</code> fragt zuerst nach Ihrer Freigabe. Auf der Seite „Agenten-Aktivität“ sehen Sie das Training, das Repository, ob es öffentlich oder privat wird, und die Lizenz. Nach Ihrer Freigabe ruft der Agent das Werkzeug erneut auf, und der Upload findet statt. Ihr Hugging-Face-Token wird nur für diesen Aufruf verwendet; Brick DNN speichert es nicht.',
      },
    ],
  },
  guards: {
    title: 'Leitplanken',
    intro: 'Ein Agent arbeitet mit Ihrem Konto. Wie weit er gehen darf, bestimmen Sie.',
    items: [
      {
        title: 'Freigaben',
        html: 'Trainings über einer von Ihnen gesetzten Rechenzeit und alles, was Daten oder Gewichte für andere sichtbar machen würde, warten auf der Seite „Agenten-Aktivität“ auf Ihre Freigabe. Ohne eigene Einstellung fragen Trainings über 15 geschätzten CPU-Minuten und jede Veröffentlichung nach. Auch Löschen kann nachfragen. Ein Agent kann seine eigenen Anfragen nicht freigeben.',
      },
      {
        title: 'Budgets je Token und App',
        html: 'Jedes Token und jede verbundene App kann ein monatliches CPU-Budget bekommen, zusätzlich zu Ihrem Tarif und Ihrem eigenen Kontobudget. Ein Token kann sein Budget nicht selbst erhöhen; das können nur Sie, in der Web-App.',
      },
      {
        title: 'Nur-Lese-Zugriff',
        html: 'Ein Token oder eine App mit Lesezugriff kann Layer nachschlagen, Netze analysieren, Code erzeugen und mit trainierten Netzen vorhersagen, aber nichts speichern, hochladen, trainieren oder löschen.',
      },
      {
        title: 'Protokoll',
        html: 'Jeder Werkzeugaufruf steht mit Token oder App, dem, was er berührt hat, dem Ergebnis und der Dauer im Protokoll. Argumente werden zusammengefasst; Dateiinhalte und Geheimnisse werden nicht gespeichert.',
      },
      {
        title: 'Gehostet in der Schweiz',
        html: 'Ihre Dateien, Trainings und Gewichte liegen auf einem Server in Genf, und dort wird auch trainiert. Was der Agent liest, etwa Zeilen eines Datensatzes, geht außerdem an den Anbieter des Assistenten, den Sie verwenden.',
      },
      {
        title: 'Code, den Sie lesen können',
        html: 'Das erzeugte PyTorch- oder scikit-learn-Skript ist gewöhnlicher Code ohne Brick DNN darin. Sie können prüfen, was der Agent gebaut hat, und es überall ausführen.',
      },
    ],
  },
  pricing: {
    title: 'Preise',
    html: `Einen Agenten zu verbinden ist kostenlos, und im kostenlosen Tarif ${free.name} darf ein Agent, was Sie in der Web-App dürfen: Netze speichern, kleine Datensätze in Ihren ${String(free.storageGb).replace('.', ',')} GB Speicher hochladen, Trainings im Rahmen von ${free.cpuHoursPerMonth} CPU-${free.cpuHoursPerMonth === 1 ? 'Stunde' : 'Stunden'} Rechenzeit im Monat und bis zu ${free.cpuMinutesPerRun} CPU-Minuten je Training starten und mit Ihren trainierten Netzen vorhersagen. Es gelten dieselben Grenzen, Freigaben und Budgets wie in der Web-App. Kostenpflichtige Tarife, ab ${starter.name} für ${starter.price} € im Monat oder ${SEMESTER_PASS.price} € für ${SEMESTER_PASS.months} Monate, bringen mehr Rechenzeit und Speicher, längere Trainings, mehr Versuche je Suche, mehr Personen je geteiltem Netz und das Teilen von Vergleichen, für Sie und Ihre Agenten gleichermaßen.`,
    button: 'Tarife und Preise',
  },
};
