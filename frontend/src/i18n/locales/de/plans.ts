import type { plans as en } from '../en/plans';
import type { Messages } from '../types';

/** Tarife, Grenzen und Nutzung (dieselben Schlüssel wie `../en/plans`). */
export const plans: Messages<typeof en> = {
  features: {
    compute_one: '{{value}} CPU-Stunde pro Monat für Trainings und Vorhersagen',
    compute_other: '{{value}} CPU-Stunden pro Monat für Trainings und Vorhersagen',
    computeUnlimited: 'Unbegrenzte Rechenzeit für Trainings und Vorhersagen',
    storage: '{{value}} GB Speicher für Daten und trainierte Modelle',
    storageUnlimited: 'Unbegrenzter Speicher',
    perRunHours_one: 'Bis zu {{value}} CPU-Stunde pro Training',
    perRunHours_other: 'Bis zu {{value}} CPU-Stunden pro Training',
    perRunMinutes: 'Bis zu {{value}} CPU-Minuten pro Training',
    concurrent_one: 'Ein Training zur selben Zeit',
    concurrent_other: '{{count}} Trainings zur selben Zeit',
    overage: 'Mehr Rechenzeit, wenn Sie sie einschalten: {{price}} pro CPU-Stunde',
    now: '(jetzt {{value}})',
  },
  short: {
    compute_one: '{{value}} CPU-Stunde pro Monat',
    compute_other: '{{value}} CPU-Stunden pro Monat',
    computeUnlimited: 'unbegrenzte Rechenzeit',
    storage: '{{value}} GB Speicher',
    storageUnlimited: 'unbegrenzten Speicher',
    perRunHours_one: 'bis zu {{value}} CPU-Stunde pro Training',
    perRunHours_other: 'bis zu {{value}} CPU-Stunden pro Training',
    perRunMinutes: 'bis zu {{value}} CPU-Minuten pro Training',
    concurrent_one: '{{count}} Training zur selben Zeit',
    concurrent_other: '{{count}} Trainings zur selben Zeit',
    perMonth: '{{price}} pro Monat',
    perYear: '{{price}} pro Jahr',
    noCharge: 'kostenlos',
    hours: '{{value}} CPU-Std.',
  },
  limit: {
    cpuTime:
      'Die Rechenzeit Ihres Kontos für diesen Monat ist aufgebraucht ({{used}} von {{limit}}). Am {{date}} steht sie wieder bereit.',
    cpuTimePlan:
      'Die Rechenzeit des Tarifs {{plan}} für diesen Monat ist aufgebraucht ({{used}} von {{limit}}). Am {{date}} steht sie wieder bereit.',
    reserved:
      'Der Rest der Rechenzeit dieses Monats ist für Ihre noch laufenden Trainings reserviert. Warten Sie, bis sie fertig sind, oder stoppen Sie eines.',
    overageCap:
      'Die Rechenzeit Ihres Tarifs und die zusätzlich erlaubte Rechenzeit sind aufgebraucht ({{used}} von {{limit}}). Ihre Grenze können Sie in den Einstellungen unter „Tarif & Verbrauch“ erhöhen.',
    ownBudget:
      'Das Monatsbudget, das Sie für Ihr Konto gesetzt haben, ist aufgebraucht ({{used}} von {{limit}}). Sie können es in den Einstellungen unter „Tarif & Verbrauch“ erhöhen.',
    runTime:
      'Dieses Training braucht voraussichtlich {{estimate}}; erlaubt sind höchstens {{limit}} pro Training.',
    runTimePlan:
      'Dieses Training braucht voraussichtlich {{estimate}}; im {{plan}}-Tarif sind höchstens {{limit}} pro Training erlaubt.',
    runTimeStopped: 'Dieses Training hat {{limit}} erreicht, das Höchste für ein Training.',
    runTimeStoppedPlan:
      'Dieses Training hat {{limit}} erreicht, das Höchste für ein Training im {{plan}}-Tarif.',
    leftThisMonth:
      'Dieses Training braucht voraussichtlich {{estimate}}, von der Rechenzeit dieses Monats sind aber nur noch {{limit}} übrig.',
    probablyStopped:
      'Es wird wahrscheinlich stoppen, bevor es fertig ist; das bis dahin Gelernte bleibt erhalten.',
    fewerEpochs: 'Trainieren Sie weniger Epochen, mit weniger Stichproben oder ein kleineres Netz.',
    storage:
      'Der Speicher Ihres Kontos ist voll: {{used}} von {{limit}}. Löschen Sie Daten oder Trainings, die Sie nicht mehr brauchen.',
    storagePlan:
      'Der Speicher des Tarifs {{plan}} ist voll: {{used}} von {{limit}}. Löschen Sie Daten oder Trainings, die Sie nicht mehr brauchen.',
    concurrent_one:
      'Ihr Konto trainiert ein Netz zur selben Zeit. Warten Sie, bis Ihr laufendes Training fertig ist, oder stoppen Sie es.',
    concurrent_other:
      'Ihr Konto trainiert {{count}} Netze zur selben Zeit. Warten Sie, bis eines fertig ist, oder stoppen Sie eines.',
    concurrentPlan_one:
      'Der {{plan}}-Tarif trainiert ein Netz zur selben Zeit. Warten Sie, bis Ihr laufendes Training fertig ist, oder stoppen Sie es.',
    concurrentPlan_other:
      'Der {{plan}}-Tarif trainiert {{count}} Netze zur selben Zeit. Warten Sie, bis eines fertig ist, oder stoppen Sie eines.',
    queued_one:
      'Ein Training eines Kontos kann in der Warteschlange warten. Warten Sie, bis Ihres gestartet ist, oder brechen Sie es ab.',
    queued_other:
      '{{count}} Trainings eines Kontos können in der Warteschlange warten. Warten Sie, bis eines gestartet ist, oder brechen Sie eines ab.',
    confirmEmail:
      'Bis die E-Mail-Adresse Ihres Kontos bestätigt ist, stehen {{limit}} Rechenzeit pro Monat bereit ({{used}} sind verbraucht). Bestätigen Sie sie in den Einstellungen unter „Profil“ für die vollen {{full}}',
    search_trials:
      'Der {{plan}}-Tarif sucht mit bis zu {{limit}} Versuchen; diese Suche hat {{wanted}}. Verringern Sie die Zahl der Versuche oder der Werte.',
    predict_file_rows:
      'Der {{plan}}-Tarif sagt bis zu {{limit}} Zeilen aus einer Datei vorher. Teilen Sie die Datei auf.',
    external_runs_per_month:
      'Der {{plan}}-Tarif protokolliert bis zu {{limit}} Trainings pro Monat aus eigenen Skripten. Der nächste Monat beginnt am 1.',
    collaborators_one:
      'Der {{plan}}-Tarif teilt ein Netz mit einer Person. Das Teilen per Link ist nicht begrenzt.',
    collaborators_other:
      'Der {{plan}}-Tarif teilt ein Netz mit bis zu {{limit}} Personen. Das Teilen per Link ist nicht begrenzt.',
    feature: {
      share_comparisons:
        'Einen Vergleich von Trainings per Link zu teilen, gehört nicht zum {{plan}}-Tarif.',
      agent_write:
        'Im {{plan}}-Tarif lesen, prüfen und sagen API-Token und KI-Assistenten vorher; Netze speichern und Trainings starten braucht einen bezahlten Tarif.',
    },
    titles: {
      cpuTime: 'Die Rechenzeit dieses Monats ist aufgebraucht',
      runTime: 'Zu lang für ein Training',
      storage: 'Der Speicher ist voll',
      concurrent: 'Es läuft bereits ein Training',
      queued: 'Zu viele Trainings warten',
      budget: 'Nicht genug Rechenbudget',
      plan: 'Mehr, als Ihr Tarif enthält',
    },
  },
  upgrade: {
    offer: 'Der {{name}}-Tarif enthält {{includes}} für {{price}} pro Monat.',
    button: 'Zu {{name}} wechseln',
    newTab: '(öffnet in einem neuen Tab)',
    overage:
      'Sie können auch Rechenzeit über Ihren Tarif hinaus erlauben: {{price}} pro CPU-Stunde, bis zu einer Grenze, die Sie setzen.',
    overageButton: 'Zusätzliche Rechenzeit erlauben',
    overageTitle: 'Rechenzeit über Ihren Tarif hinaus',
    seePlans: 'Tarife ansehen',
    usageAndBudget: 'Tarif & Verbrauch',
  },
  usage: {
    label: 'Nutzung in diesem Monat',
    compute: '{{used}} von {{limit}}',
    storage: '{{used}} von {{limit}} Speicher',
    computeNearly: '{{percent}} % der Rechenzeit dieses Monats sind verbraucht.',
    computeFull:
      'Die Rechenzeit dieses Monats ist aufgebraucht; am {{date}} steht sie wieder bereit.',
    storageNearly: '{{percent}} % Ihres Speichers sind belegt.',
    storageFull: 'Ihr Speicher ist voll.',
    offer: '{{name}} enthält {{includes}} für {{price}} pro Monat.',
    fits_one: 'In den Rest passt etwa {{count}} Training wie dieses.',
    fits_other: 'In den Rest passen etwa {{count}} Trainings wie dieses.',
    menu: '{{plan}}-Tarif · {{usage}}',
    menuNoPlan: 'Rechenzeit diesen Monat: {{usage}}',
    trainings: 'Trainings {{value}}',
    predictions: 'Vorhersagen {{value}}',
    moreSources_one: '{{count}} weiteres Token oder eine weitere App',
    moreSources_other: '{{count}} weitere Token oder Apps',
    noLimit: '{{used}} · keine Grenze',
    menuLabel: 'Ihr Tarif und Ihre Nutzung',
  },
  estimate: {
    mayUseRunLimit: 'Es darf bis zu {{limit}} verwenden (die Grenze pro Training).',
    mayUseBudget: 'Es darf bis zu {{limit}} verwenden (der Rest Ihres Budgets).',
    left: 'Noch {{remaining}} in diesem Monat, bis {{date}}.',
  },
  cores: {
    topic: 'CPU-Zeit',
    count_one: '{{count}} Kern',
    count_other: '{{count}} Kerne',
    elapsed: '{{duration}} Laufzeit',
    explain_one:
      'CPU-Zeit zählt die Zeit jedes Prozessorkerns, den ein Training nutzt. Dieses nutzt 1 Kern: Eine Minute Training ist 1 CPU-Minute.',
    explain_other:
      'CPU-Zeit zählt die Zeit jedes Prozessorkerns, den ein Training nutzt: Auf {{count}} Kernen ist eine Minute Training bis zu {{count}} CPU-Minuten. Manche Schritte nutzen weniger Kerne.',
    estimate_one: 'Nutzt 1 Kern: 1 Minute Training = 1 CPU-Minute.',
    estimate_other: 'Nutzt {{count}} Kerne: 1 Minute Training = {{count}} CPU-Minuten.',
    usage_one:
      'CPU-Zeit zählt jeden Prozessorkern: Ein Training nutzt hier 1 Kern, 1 CPU-Minute pro Minute.',
    usage_other:
      'CPU-Zeit zählt jeden Prozessorkern: Ein Training nutzt hier {{count}} Kerne, also bis zu {{count}} CPU-Minuten pro Minute.',
  },
  pricing: {
    monthly: 'Monatlich',
    yearly: 'Jährlich',
    billing: 'Zahlungsweise',
    perYear: 'pro Jahr',
    perMonthEquivalent: '{{price}} pro Monat',
    yearlySaving: '{{percent}} % weniger als bei monatlicher Zahlung',
    yearlyOnlyMonthly: 'Nur monatlich',
    overage:
      'Ist die Rechenzeit eines bezahlten Tarifs aufgebraucht, stoppen Trainings, sofern Sie in den Einstellungen unter „Tarif & Verbrauch“ nicht selbst mehr erlauben: abgerechnet pro CPU-Stunde zum Preis Ihres Tarifs, bis zu einer Grenze, die Sie setzen.',
    education:
      'Für Lehre und Forschung gibt es auf Anfrage einen Rabatt: <contact>schreiben Sie uns</contact>.',
    notSold: 'Hier werden keine Tarife verkauft',
    notSoldText:
      'Dieser Server verkauft keine Tarife. Netze bauen und Code erzeugen ist kostenlos; was Ihr Konto trainieren und speichern darf, steht in den Einstellungen unter „Tarif & Verbrauch“.',
    toAccount: 'Verbrauch ansehen',
    toEditor: 'Editor öffnen',
    failed: 'Die Tarife konnten nicht geladen werden',
    failedText: 'Der Server hat nicht geantwortet. Ihr Konto und Ihre Daten sind nicht betroffen.',
    retry: 'Erneut versuchen',
    periodPaid: 'Die Preise gelten pro Monat oder pro Jahr',
    pass: 'Oder einmalig: {{price}} für {{count}} Monate, ohne Abonnement.',
    passButton: '{{name}} für {{count}} Monate holen',
    passUntil: 'Sie haben {{name}} bis {{date}} (für einige Monate gekauft, ohne Abonnement).',
    compare: 'Alle Leistungen im Vergleich',
    compareCaption: 'Was die Tarife enthalten, nebeneinander',
    recommended: 'Empfohlen',
    yearlyUpTo: 'Bis zu {{percent}} % günstiger',
    goodToKnow: 'Gut zu wissen',
    card: {
      compute_one: '{{value}} CPU-Stunde pro Monat',
      compute_other: '{{value}} CPU-Stunden pro Monat',
      computeUnlimited: 'Unbegrenzte Rechenzeit',
      storage: '{{value}} GB Speicher',
      storageUnlimited: 'Unbegrenzter Speicher',
      /** How many trainings like the example Small CNN (MNIST) the compute holds (planCard.ts). */
      trainings_one: '≈ {{value}} Training wie das kleine CNN auf MNIST pro Monat',
      trainings_other: '≈ {{value}} Trainings wie das kleine CNN auf MNIST pro Monat',
    },
    cells: {
      hours_one: '{{value}} CPU-Stunde',
      hours_other: '{{value}} CPU-Stunden',
      minutes: '{{value}} CPU-Minuten',
      storage: '{{value}} GB',
      perCpuHour: '{{price}} pro CPU-Stunde',
    },
    plan: 'Tarif',
    unlimited: 'Unbegrenzt',
    yes: 'Enthalten',
    no: 'Nicht enthalten',
    rows: {
      compute: 'Rechenzeit pro Monat',
      storage: 'Speicher',
      perRun: 'Längstes Training',
      concurrent: 'Trainings gleichzeitig',
      overage: 'Zusätzliche Rechenzeit, wenn Sie sie einschalten',
      search_trials: 'Versuche je Hyperparametersuche',
      predict_file_rows: 'Zeilen je Datei-Vorhersage',
      external_runs_per_month: 'Protokollierte Trainings aus eigenen Skripten pro Monat',
      collaborators: 'Personen, mit denen ein Netz geteilt wird',
      share_comparisons: 'Vergleiche von Trainings per Link teilen',
      agent_write: 'API-Token und KI-Assistenten',
      queue: 'Wenn der Server ausgelastet ist',
      support: 'Hilfe',
    },
    agents: { full: 'Voller Zugriff', read: 'Lesen, prüfen und vorhersagen' },
    queue: {
      first: 'Startet zuerst',
      before: 'Startet vor günstigeren Tarifen',
      normal: 'Der Reihe nach',
    },
    support: {
      docs: 'Dokumentation und Anleitungen',
      email: 'Per E-Mail',
      email_preferred: 'Per E-Mail, bevorzugt beantwortet',
      email_1_day: 'Per E-Mail innerhalb eines Werktags',
    },
    alwaysFree:
      'In jedem Tarif kostenlos: Netze bauen, Code exportieren, Beispiele und Anleitungen, Netze per Link teilen, KI-Agenten verbinden.',
    onRequest:
      'Auf Anfrage: {{offers}}. <contact>Schreiben Sie uns</contact> oder sehen Sie im <sheet>Preisblatt dieser Angebote</sheet> nach.',
    offers: {
      team: 'ein Team-Tarif ({{price}} pro Monat für {{seats}} Plätze, Rechnung direkt; Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer)',
      teamPlain: 'ein Team-Tarif',
      course: 'Kurslizenzen',
    },
    planLabel: '{{name}}-Tarif',
  },
  gate: {
    create: 'Kostenloses Konto erstellen',
    logIn: 'Anmelden',
    toChoose: 'Kostenloses Konto erstellen, um {{name}} zu wählen',
  },
  footer: {
    support: 'Dieses Projekt unterstützen',
  },
};
