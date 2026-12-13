import type { guest as en } from '../en/guest';
import type { Messages } from '../types';

export const guest: Messages<typeof en> = {
  note: {
    title: 'Sie sehen Beispiele.',
    text: 'Melden Sie sich an, um eigene Daten hochzuladen, zu trainieren und Ergebnisse zu behalten.',
    action: 'Kostenloses Konto erstellen',
  },
  examples_one: '{{count}} Beispiel',
  examples_other: '{{count}} Beispiele',
  signInToTrain: 'Anmelden, um zu trainieren',
  signInToPredict: 'Anmelden, um vorherzusagen',
  noAccount: 'Noch kein Konto?',
  signUpFree: 'Kostenlos registrieren',
  training: {
    uploadNote:
      'Eigene Datensätze gibt es nach der Anmeldung: aus dem Schritt Daten oder hochgeladen. Bis dahin wählen Sie einen mitgelieferten Datensatz.',
    exampleTitle: 'So sieht ein fertiges Training aus',
    exampleOf: '{{name}} mit {{dataset}}',
    viewResults: 'Ergebnisse ansehen',
  },
  runs: {
    intro: 'Fertige Trainings der Beispiele: Kurven, Bewertung, Erklärungen und Code.',
    emptyTitle: 'Noch keine Beispiele',
    empty:
      'Auf diesem Server gibt es noch keine Beispiel-Trainings. Melden Sie sich an, um ein Netz mit einem mitgelieferten Datensatz zu trainieren.',
    allExamples: 'Alle Beispiele',
    filesNote:
      'Die Gewichte eines Beispiels bleiben auf dem Server. Trainieren Sie es selbst, um sie herunterzuladen und Vorhersagen zu machen.',
    explainNote:
      'Diese Erklärungen sind vorab berechnet. Melden Sie sich an, um weitere Daten und Ihre eigenen Trainings zu erklären.',
  },
  data: {
    examples: 'Beispiele',
    example: 'Beispiel',
    exampleHint: 'Ein Beispiel: ansehen, nichts ändern',
    tables: 'Beispiel-Tabellen',
    emptyTitle: 'Noch keine Beispieldaten',
    empty:
      'Auf diesem Server gibt es noch keine Beispiel-Tabelle. Melden Sie sich an, um eigene Daten zu importieren.',
  },
};
