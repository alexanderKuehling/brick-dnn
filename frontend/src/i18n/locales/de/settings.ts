import type { settings as en } from '../en/settings';
import type { Messages } from '../types';

export const settings: Messages<typeof en> = {
  title: 'Einstellungen',
  sentence: 'Ihr Konto, Ihr Tarif und was KI-Agenten in Ihrem Namen tun dürfen.',
  nav: {
    label: 'Bereiche der Einstellungen',
    account: 'Konto',
    agents: 'Agenten',
  },
  sections: {
    profile: 'Profil',
    security: 'Sicherheit',
    plan: 'Tarif & Verbrauch',
    agents: 'API & Agenten',
    activity: 'Aktivität',
    data: 'Ihre Daten',
    delete: 'Konto löschen',
  },
  couldNotLoad: 'Ihr Konto konnte nicht geladen werden',
  profile: {
    appearance: 'Sprache und Design',
    appearanceText: 'Wie Brick DNN aussieht und mit Ihnen spricht.',
    language: 'Sprache',
    languageHint: 'Der App und der E-Mails, die Brick DNN Ihnen schickt.',
    theme: 'Design',
    themeHint: 'Auf diesem Gerät.',
    light: 'Hell',
    dark: 'Dunkel',
    auto: 'Auto',
  },
  security: {
    sentence: 'Ihr Passwort und die Zwei-Faktor-Authentifizierung.',
  },
  plan: {
    planResets: '{{plan}} · setzt sich am {{date}} zurück',
    usageResets: 'Rechenzeit und Speicher dieses Monats · setzt sich am {{date}} zurück',
    compare: 'Tarife vergleichen',
    compute: 'Rechenzeit',
    storage: 'Speicher',
    of: 'von {{limit}}',
    noLimit: 'kein Limit',
    fits_one: 'Noch etwa {{count}} Training',
    fits_other: 'Noch etwa {{count}} Trainings',
    fitsLike: 'wie „{{name}}“ ({{cpu}} je Training) in diesem Monat.',
    budget: 'Ihr Monatsbudget: {{budget}}.',
    noBudget: 'Kein eigenes Monatsbudget festgelegt.',
    agentBudgets: 'API-Token und Apps können eigene Budgets haben: <0>API & Agenten</0>.',
    billing: 'Abrechnung',
    billingText: 'Ihr Abonnement, Ihre Zahlungsmethode und Ihre Rechnungen.',
    overage: 'Über das Kontingent hinaus',
    overageText: 'Mehr Rechenzeit, als Ihr Tarif im Monat enthält, wenn Sie das möchten.',
    runs: 'Trainings in diesem Monat',
    runsText: 'Ihre letzten Trainings und die Rechenzeit, die sie gebraucht haben.',
    allRuns: 'Alle Trainings',
    run: 'Training',
    status: 'Status',
    started: 'Gestartet',
  },
  agents: {
    sentence:
      'KI-Assistenten und Ihre eigenen Skripte nutzen Brick DNN in Ihrem Namen. Was sie tun, steht unter <0>Aktivität</0>.',
    access: 'Zugriff',
    tokensCaution:
      'Behandeln Sie Token wie Passwörter: Wer eines hat, kann Ihr Konto im Rahmen des Tokens nutzen, bis es abläuft oder Sie es widerrufen.',
    connect: 'Einen KI-Assistenten verbinden (MCP)',
    approvalsText: 'Was Token und Apps tun dürfen, ohne Sie vorher zu fragen.',
  },
  activity: {
    title: 'Agenten-Aktivität',
  },
  data: {
    sentence: 'Was dieser Server zu Ihrem Konto speichert.',
  },
  menu: {
    settings: 'Einstellungen',
    agents: 'API & Agenten',
    comparePlans: 'Tarife vergleichen',
    theme: 'Design',
  },
};
