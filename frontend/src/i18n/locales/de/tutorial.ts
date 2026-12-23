import type { tutorial as en } from '../en/tutorial';
import type { Messages } from '../types';

/** Die Einführung nach der ersten Anmeldung (src/tutorial). */
export const tutorial: Messages<typeof en> = {
  label: 'Erste Schritte mit Brick DNN',
  sections: {
    data: 'Daten',
    build: 'Modell bauen',
    train: 'Trainieren',
  },
  progress: 'Abschnitt {{section}}, Schritt {{step}} von {{steps}}',
  stepOf: '{{step}}/{{steps}}',
  skipSection: 'Abschnitt überspringen',
  finish: 'Fertig',
  connectAgent: 'Ich will nur Claude verbinden',
  steps: {
    welcome: {
      title: 'Willkommen bei Brick DNN!',
      body: 'Hier bauen Sie neuronale Netze aus Bausteinen, sehen ihre Formen sofort und trainieren sie direkt hier. Diese Einführung dauert etwa zwei Minuten.',
    },
    data: {
      title: 'Woher die Daten kommen',
      body: 'Unter „Daten“ finden Sie mitgelieferte Datensätze wie MNIST, oder Sie laden eine eigene CSV-Datei oder Bilder hoch und bereiten sie auf. Für diese Einführung nehmen wir MNIST: Sie müssen nichts hochladen.',
    },
    example: {
      title: 'Ein Netz auf der Arbeitsfläche',
      body: 'Netze entstehen aus Schichten der Palette: auf die Arbeitsfläche ziehen und verbinden. Für einen schnellen Start laden Sie ein kleines CNN für handgeschriebene Ziffern.',
      load: 'Kleines CNN laden',
      loaded: 'Geladen: „{{name}}“',
    },
    check: {
      title: 'Die Formen werden beim Bauen geprüft',
      body: 'Jede Schicht zeigt ihre Ausgabeform, und dieses Badge sagt, ob das ganze Netz zusammenpasst. Grün heißt: bereit zum Training.',
      waiting: 'Das Netz wird geprüft …',
      valid: 'Alle Formen passen.',
      invalid: 'Noch passt etwas nicht: Das Badge zeigt, was.',
    },
    code: {
      title: 'Ihr Netz als Code',
      body: '„Code“ zeigt den erzeugten PyTorch-Code, „.py exportieren“ lädt ihn als Datei herunter, die für sich allein läuft.',
    },
    train: {
      title: 'Trainieren',
      body: 'Klicken Sie auf „Trainieren“, um das Trainingsfenster zu öffnen.',
      open: 'Training öffnen',
      pick: 'Wählen Sie den mitgelieferten Datensatz MNIST und klicken Sie dann auf „Trainieren (Demo)“.',
      running:
        'Das Beispiel-Training wird abgespielt: Verlust und Genauigkeit erscheinen Epoche für Epoche. Die Zeile unter dem Namen zeigt Prozessorkerne und Laufzeit.',
      done: 'Fertig! Als Nächstes: Was das Ergebnis sagt.',
    },
    results: {
      title: 'Das Ergebnis',
      body: 'Die Kacheln zeigen Verlust und Genauigkeit, die Kurven den Verlauf des Trainings. Direkt unter der Zusammenfassung probieren Sie das Modell aus („Vorhersagen“) und laden die Gewichte herunter.',
    },
    usage: {
      title: 'Rechenzeit und Tarife',
      body: 'Trainings zählen in CPU-Minuten; das Kontomenü zeigt, wie viel Sie diesen Monat verbraucht haben.',
      plan_one: 'Ihr Tarif „{{plan}}“ enthält {{hours}} CPU-Stunde im Monat.',
      plan_other: 'Ihr Tarif „{{plan}}“ enthält {{hours}} CPU-Stunden im Monat.',
      unconfirmed: 'Bis Sie Ihre E-Mail-Adresse bestätigen: {{minutes}} CPU-Minuten.',
      pricing: 'Tarife und Preise',
    },
    agents: {
      title: 'Zusammen mit KI-Agenten arbeiten',
      body: 'Claude und andere KI-Agenten können über MCP Netze für Sie bauen und trainieren: Legen Sie dazu im Kontomenü unter „API & Agenten“ ein Token an.',
    },
    done: {
      title: 'Alles bereit',
      body: 'Das war die Einführung. Das Netz liegt noch auf der Arbeitsfläche: Ändern Sie es, trainieren Sie es mit echten Daten oder starten Sie mit einem anderen Beispiel. Viel Spaß!',
    },
  },
  demo: {
    title: 'Training',
    badge: 'Beispiel-Training: keine Rechenzeit',
    note: 'Ein aufgezeichnetes Training dieses kleinen CNN wird abgespielt. Es wird nichts gerechnet, es zählt nicht zu Ihren CPU-Minuten und erscheint nicht in Ihren Trainings.',
    dataset: 'Daten',
    random: 'Zufällige Testdaten',
    mnist: 'MNIST (mitgeliefert): handgeschriebene Ziffern, 28×28',
    upload: 'Eigene Daten (CSV, Bilder)',
    uploadHint: 'Laden Sie sie unter „Daten“ hoch.',
    settings: '{{epochs}} Epochen · Batchgröße {{batch}} · Adam',
    start: 'Trainieren (Demo)',
    message:
      '{{epochs}} Epochen beendet; behalten wurden die Gewichte von Epoche {{best}} (niedrigster Validierungsverlust).',
  },
};
