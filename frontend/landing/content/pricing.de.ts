/**
 * Die deutsche Preisseite (/de/preise/). Die Zahlen kommen aus site.ts (den Tarifen von
 * brickdnn.com), die Bedingungen aus den Nutzungsbedingungen und der Erstattungsregel
 * (deploy/sites/brickdnn.com/legal/) und aus docs/billing.md. Gebucht wird auf /pricing in der App.
 */
import {
  ABOUT_PATHS,
  CONTACT_EMAIL,
  FREE_CPU_MINUTES_UNCONFIRMED,
  OFFERS_DATE,
  OFFERS_PATHS,
  PLANS,
  PRICING_PATHS,
  SEMESTER_PASS,
  TEACHING_PATHS,
  TEAM_ON_REQUEST,
  type PlanFacts,
} from '../site.ts';
import type { OffersPageContent, PricingPageContent } from './types.ts';

function number(value: number): string {
  return String(value).replace('.', ',');
}

function euro(amount: number): string {
  return `${Number.isInteger(amount) ? amount : amount.toFixed(2).replace('.', ',')} €`;
}

function cpuHours(hours: number): string {
  return `${number(hours)} CPU-${hours === 1 ? 'Stunde' : 'Stunden'}`;
}

function cpuTime(minutes: number): string {
  return minutes >= 60 && minutes % 60 === 0 ? cpuHours(minutes / 60) : `${minutes} CPU-Minuten`;
}

const free = PLANS.find((plan) => plan.price === 0)!;
const paid = PLANS.filter((plan) => plan.price > 0);
const cheapest = paid[0];
const passPlan = PLANS.find((plan) => plan.key === SEMESTER_PASS.plan)!;
const overagePrices = paid
  .filter((plan) => plan.overagePrice !== null)
  .map((plan) => `${euro(plan.overagePrice!)} (${plan.name})`)
  .join(', ');
const yearlyPrices = paid
  .filter((plan) => plan.pricePerYear !== null)
  .map((plan) => `${plan.name} ${euro(plan.pricePerYear!)}`)
  .join(', ');

/** „5“, „unbegrenzt“ */
function amount(value: number | null): string {
  return value === null ? 'unbegrenzt' : value.toLocaleString('de-DE');
}

const SUPPORT: Record<PlanFacts['support'], string> = {
  docs: 'Dokumentation und Anleitungen',
  email: 'per E-Mail',
  email_preferred: 'per E-Mail, bevorzugt beantwortet',
  email_1_day: 'per E-Mail, Antwort innerhalb eines Werktags',
};

/** Was die Tarife außer Rechenzeit und Speicher unterscheidet, als Tabelle. */
const gates = `<div class="table" role="region" aria-labelledby="differences-caption" tabindex="0"><table><caption id="differences-caption">Was die Tarife sonst unterscheidet</caption><thead><tr><th scope="col">Tarif</th><th scope="col">Versuche je Hyperparametersuche</th><th scope="col">Zeilen je Datei-Vorhersage</th><th scope="col">Trainings aus eigenen Skripten im Monat</th><th scope="col">Personen je geteiltem Netz</th><th scope="col">Hilfe</th></tr></thead><tbody>${PLANS.map(
  (plan) =>
    `<tr><th scope="row">${plan.name}</th><td>${amount(plan.searchTrials)}</td><td>${amount(plan.predictFileRows)}</td><td>${amount(plan.externalRunsPerMonth)}</td><td>${amount(plan.collaborators)}</td><td>${SUPPORT[plan.support]}</td></tr>`
).join('')}</tbody></table></div>`;
const mail = `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`;
/** Der Team-Tarif, wie ihn der Betreiber als Kleinunternehmer (§ 19 UStG) berechnet. */
const team = `${euro(TEAM_ON_REQUEST.price)} pro Monat für ${TEAM_ON_REQUEST.seats} Plätze, Rechnung direkt (Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer)`;
const withFeatures = PLANS.filter((plan) => plan.shareComparisons);
const highest = Math.max(...PLANS.map((plan) => plan.priority));

/** „Starter, Plus und Pro“ */
function names(plans: PlanFacts[]): string {
  const all = plans.map((plan) => plan.name);
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} und ${all.at(-1)}`;
}

/** Was jeder kostenpflichtige Tarif bietet, als Liste von Leistungen. */
const deliverables = paid
  .map((plan) => {
    const items = [
      `${cpuHours(plan.cpuHoursPerMonth)} Rechenzeit im Monat für Trainings und Vorhersagen auf dem Server`,
      `${number(plan.storageGb)} GB Speicher für Daten, Trainingsdatensätze und trainierte Modelle`,
      `Bis zu ${cpuTime(plan.cpuMinutesPerRun)} je Training, ${plan.concurrentTrainings === 1 ? 'ein Training' : `${plan.concurrentTrainings} Trainings`} gleichzeitig`,
      ...(plan.priority === highest
        ? ['Trainings starten zuerst, wenn der Server ausgelastet ist']
        : plan.priority > 0
          ? ['Trainings starten vor denen günstigerer Tarife, wenn der Server ausgelastet ist']
          : []),
      ...(plan.overagePrice !== null
        ? [
            `Zusätzliche Rechenzeit über das Kontingent hinaus, wenn Sie sie einschalten: ${euro(plan.overagePrice)} je CPU-Stunde`,
          ]
        : []),
      `Hyperparametersuchen mit ${plan.searchTrials === null ? 'beliebig vielen' : `bis zu ${amount(plan.searchTrials)}`} Versuchen; Datei-Vorhersagen mit bis zu ${amount(plan.predictFileRows)} Zeilen`,
      `${plan.externalRunsPerMonth === null ? 'Beliebig viele' : amount(plan.externalRunsPerMonth)} Trainings im Monat aus eigenen Skripten`,
      `Netze mit ${plan.collaborators === null ? 'beliebig vielen Personen' : `bis zu ${amount(plan.collaborators)} Personen`} teilen`,
      ...(plan.shareComparisons ? ['Vergleiche von Trainings per Link teilen'] : []),
      'API-Token und KI-Assistenten (MCP), die dürfen, was Sie in der Web-App dürfen',
      `Hilfe: ${SUPPORT[plan.support]}`,
    ];
    const yearly = plan.pricePerYear !== null ? ` oder ${euro(plan.pricePerYear)} im Jahr` : '';
    const pass =
      plan.key === SEMESTER_PASS.plan
        ? `Auch als Semesterpass: ${SEMESTER_PASS.months} Monate für ${euro(SEMESTER_PASS.price)}, einmalig bezahlt.`
        : '';
    return `<h3>${plan.name}: ${euro(plan.price)} im Monat${yearly}</h3><ul class="checks">${items.map((item) => `<li>${item}</li>`).join('')}</ul>${pass ? `<p>${pass}</p>` : ''}`;
  })
  .join('');

export const pricingDe: PricingPageContent = {
  title: 'Preise von Brick DNN – Tarife für Training, Rechenzeit und Speicher',
  description: `Bauen und Code-Export sind kostenlos. Tarife ab ${euro(cheapest.price)} im Monat inkl. MwSt.: Rechenzeit, Speicher und Laufzeit je Training im Vergleich.`,
  h1: 'Preise und Tarife',
  lead: `Netze bauen, prüfen und als Code exportieren ist kostenlos und geht ohne Konto. Die Tarife unterscheiden sich darin, wie viel Rechenzeit der Server jeden Monat für Ihre Trainings und Vorhersagen aufwendet und wie viel er für Sie speichert. Alle Preise gelten pro Monat und enthalten die Umsatzsteuer; bei jährlicher Zahlung kosten die Tarife weniger.`,
  plans: {
    title: 'Die Tarife im Überblick',
    recommended: 'Empfohlen',
    compare: 'Die Tarife als Tabelle vergleichen',
    card: (plan: PlanFacts) => ({
      price: euro(plan.price),
      per: 'pro Monat',
      yearly: plan.pricePerYear !== null ? `oder ${euro(plan.pricePerYear)} pro Jahr` : null,
      facts: [
        `${cpuHours(plan.cpuHoursPerMonth)} Rechenzeit pro Monat`,
        `${number(plan.storageGb)} GB Speicher`,
        `Bis zu ${cpuTime(plan.cpuMinutesPerRun)} pro Training`,
        plan.concurrentTrainings === 1
          ? 'Ein Training zur selben Zeit'
          : `${plan.concurrentTrainings} Trainings gleichzeitig`,
      ],
      pass:
        plan.key === SEMESTER_PASS.plan
          ? `Oder einmalig: ${euro(SEMESTER_PASS.price)} für ${SEMESTER_PASS.months} Monate, ohne Abonnement.`
          : null,
    }),
  },
  caption: 'Tarife auf brickdnn.com, Preise pro Monat inklusive Umsatzsteuer',
  columns: [
    'Tarif',
    'Preis pro Monat',
    'Rechenzeit pro Monat',
    'Speicher',
    'Längstes Training',
    'Trainings gleichzeitig',
  ],
  row: (plan: PlanFacts) => [
    plan.name,
    euro(plan.price),
    cpuHours(plan.cpuHoursPerMonth),
    `${number(plan.storageGb)} GB`,
    cpuTime(plan.cpuMinutesPerRun),
    String(plan.concurrentTrainings),
  ],
  buy: {
    title: 'Einen Tarif buchen',
    html: 'Gebucht wird auf der <a href="/pricing">Preisseite der App</a>: Melden Sie sich an, wählen Sie einen Tarif, und Paddle öffnet den Bezahlvorgang. Der Tarif gilt, sobald die Zahlung bestätigt ist, meist nach wenigen Sekunden. Unter <strong>Konto</strong> sehen Sie danach Ihren Tarif, wann er sich verlängert, und können ihn wechseln oder kündigen.',
    button: 'Zur Preisseite der App',
  },
  sections: [
    {
      id: 'leistungen',
      title: 'Was ein kostenpflichtiger Tarif bietet',
      html: `<p>Jeder kostenpflichtige Tarif enthält alles, was der kostenlose Tarif enthält, und dazu Folgendes. Die Preise enthalten die Umsatzsteuer.</p>${deliverables}`,
    },
    {
      id: 'kostenlos',
      title: 'Was kostenlos ist',
      html: `<ul class="checks"><li>Netze und klassische Modelle bauen, die Formen prüfen lassen und den PyTorch- oder scikit-learn-Code exportieren: ohne Konto und ohne Grenze.</li><li>Der kostenlose Tarif ${free.name} für jedes Konto ohne Abo: ${cpuHours(free.cpuHoursPerMonth)} Rechenzeit im Monat, ${number(free.storageGb)} GB Speicher und bis zu ${cpuTime(free.cpuMinutesPerRun)} je Training. Das reicht etwa für ein U-Net auf den eingebauten Shapes-Daten oder ein kleines CNN auf MNIST. Eine Zahlungsmethode brauchen Sie dafür nicht. Bis Sie die E-Mail-Adresse Ihres Kontos bestätigt haben, sind es ${FREE_CPU_MINUTES_UNCONFIRMED} CPU-Minuten im Monat.</li><li>Als Rechenzeit zählen nur Trainings und Vorhersagen (auch die Erklärungen eines trainierten Modells); Netzanalysen, Prüfungen und das Erzeugen von Code zählen nicht.</li></ul>`,
    },
    {
      id: 'rechenzeit',
      title: 'Rechenzeit',
      html: '<p>Eine CPU-Stunde ist eine Stunde eines Prozessorkerns, der an Ihren Trainings oder Vorhersagen arbeitet. Ein Training auf vier Kernen verbraucht also vier CPU-Minuten pro Minute: eine CPU-Stunde in einer Viertelstunde. Das Kontingent gilt je Kalendermonat; nicht genutzte Stunden verfallen am Monatsende.</p><p>Vor jedem Start schätzt Brick DNN die Rechenzeit des geplanten Trainings und warnt, wenn sie knapp wird. Ist das Kontingent aufgebraucht, beginnt kein neues Training mehr, bis der nächste Monat beginnt, Sie den Tarif wechseln oder zusätzliche Rechenzeit einschalten.</p>',
    },
    {
      id: 'je-training',
      title: 'Grenze je Training',
      html: '<p>„Längstes Training“ ist die Rechenzeit, die ein einzelnes Training höchstens verbrauchen darf. Erreicht ein Training diese Grenze oder den Rest des Monatskontingents, hält es von selbst an und behält die Gewichte der besten Epoche bis dahin, wie bei einem Stopp von Hand. Ein klassisches Modell, das gerade angepasst wird, lässt sich nicht unterbrechen und wird dann nicht gespeichert. Die Spalte „Trainings gleichzeitig“ sagt, wie viele Trainings Ihres Kontos zugleich laufen dürfen; weitere warten in der Warteschlange.</p>',
    },
    {
      id: 'speicher',
      title: 'Speicher',
      html: '<p>Zum Speicher zählen importierte Tabellen im Bereich Daten, Trainingsdatensätze und die Dateien abgeschlossener Trainings (Gewichte und Protokoll). Netze selbst zählen nicht. Ist der Speicher voll, nimmt Brick DNN keine neuen Uploads an, bis Sie etwas löschen oder in einen größeren Tarif wechseln. Endet ein Abo, wird nichts gelöscht; solange mehr gespeichert ist, als der kostenlose Tarif vorsieht, können Sie nur nichts Neues hochladen.</p>',
    },
    {
      id: 'zusaetzlich',
      title: 'Zusätzliche Rechenzeit',
      html: `<p>In den kostenpflichtigen Tarifen können Sie Rechenzeit über das Kontingent hinaus je CPU-Stunde nutzen: ${overagePrices}. Das ist ausgeschaltet, bis Sie es unter <strong>Konto</strong> selbst einschalten, auf Wunsch mit einer Obergrenze in CPU-Stunden. Abgerechnet wird nach Ablauf des Kalendermonats über Ihr Abo, bei einer Kündigung oder Kontolöschung sofort. Ohne den Schalter endet ein Training, wenn das Kontingent aufgebraucht ist.</p>`,
    },
    {
      id: 'jahr-und-semester',
      title: 'Jährlich zahlen und der Semesterpass',
      html: `<p>Bei jährlicher Zahlung kosten die Tarife: ${yearlyPrices}. Tarif und monatliche Kontingente sind dieselben; ein laufendes Abo behält seine Zahlungsweise, auch wenn Sie den Tarif wechseln.</p><p>Der <strong>Semesterpass</strong> gibt den Tarif ${passPlan.name} für ${SEMESTER_PASS.months} Monate für ${euro(SEMESTER_PASS.price)}, einmalig bezahlt. Er ist kein Abo: Er verlängert sich nicht und muss nicht gekündigt werden; danach gilt wieder der kostenlose Tarif, und nichts wird gelöscht. Zusätzliche Rechenzeit über das Kontingent hinaus gibt es nur mit einem Abo.</p>`,
    },
    {
      id: 'unterschiede',
      title: 'Was die Tarife sonst unterscheidet',
      html: `${gates}<ul class="checks"><li>Vergleiche von Trainings per Link teilen gehört zu ${names(withFeatures)}.</li><li>API-Token und KI-Assistenten (MCP) dürfen in jedem Tarif, auch in ${free.name}, was Sie in der Web-App dürfen: Netze speichern, Daten hochladen, Trainings starten und vorhersagen, mit denselben Grenzen, Freigaben und Budgets.</li><li>Ist der Server ausgelastet, starten Trainings von Plus vor denen von Starter und Free, die von Pro zuerst.</li><li>In jedem Tarif kostenlos: Netze bauen, Code exportieren, Beispiele und Anleitungen, Netze per Link teilen, KI-Agenten verbinden.</li><li>Was ein Konto oder ein Netz schon hat, bleibt bei einem Wechsel in einen kleineren Tarif erhalten; nur Neues ist dann begrenzt.</li></ul>`,
    },
    {
      id: 'auf-anfrage',
      title: 'Teams und Kurse',
      html: `<p>Auf Anfrage: ein Team-Tarif zu ${team} und Kurslizenzen für Lehrveranstaltungen. Schreiben Sie an ${mail}.</p><p>Was jedes Angebot enthält und wie es berechnet wird, steht im <a href="${OFFERS_PATHS.de}">Preisblatt der Angebote auf Anfrage</a>, das Sie drucken oder als PDF speichern können.</p>`,
    },
    {
      id: 'umsatzsteuer',
      title: 'Umsatzsteuer, Zahlung und Rechnung',
      html: '<p>Alle Preise der Tarife enthalten die Umsatzsteuer. Verkäufer der Tarife ist Paddle.com Market Ltd (Paddle) als Händler (Merchant of Record): Paddle zeigt den Bezahlvorgang, nimmt die Zahlung an, berechnet und führt die Umsatzsteuer Ihres Landes ab und stellt die Rechnung aus. Ihre Zahlungsdaten geben Sie nur bei Paddle ein; Brick DNN erfährt lediglich, welches Abo Ihr Konto hat. Zahlungsmethode und Rechnungen finden Sie im Kundenportal von Paddle, das die Seite <strong>Konto</strong> verlinkt.</p><p>Die Angebote auf Anfrage werden nicht über Paddle verkauft: Der Betreiber stellt sie direkt in Rechnung, als Kleinunternehmer nach § 19 UStG ohne Umsatzsteuer.</p>',
    },
    {
      id: 'fortbestand',
      title: 'Wenn der Dienst endet',
      html: `<p>Brick DNN wird von einer Person betrieben; die Frage ist also berechtigt. Sollte der gehostete Dienst einmal enden müssen, kündige ich das mindestens 90 Tage vorher an, per E-Mail an jedes Konto und auf dieser Website. Bis zum letzten Tag funktionieren alle Exporte, im Voraus bezahlte Zeit nach dem Ende (etwa eines Jahrestarifs oder Semesterpasses) erstatte ich anteilig, und der Quellcode bleibt unter der Apache-Lizenz 2.0 verfügbar. Die Zusagen im Einzelnen: <a href="${ABOUT_PATHS.de}#fortbestand">Wenn der Dienst endet</a>.</p>`,
    },
    {
      id: 'lehre',
      title: 'Lehre und Forschung',
      html: `<p>Studierende bauen und exportieren Netze ohne Konto, und der kostenlose Tarif reicht für kleine Trainings. Für Lehrveranstaltungen und Forschungsgruppen gibt es auf Anfrage einen Rabatt: ${mail}. Was ein Kurs sonst braucht, steht auf der Seite <a href="${TEACHING_PATHS.de}">Brick DNN in der Lehre</a>.</p>`,
    },
  ],
  faq: {
    title: 'Häufige Fragen zur Abrechnung',
    items: [
      {
        question: 'Wie kündige ich?',
        html: 'Jederzeit zum Ende des bezahlten Zeitraums (Monat oder Jahr), unter <strong>Konto</strong> oder im Kundenportal von Paddle. Bis dahin behalten Sie den Tarif und können die Kündigung zurücknehmen. Danach wird nichts mehr abgebucht.',
      },
      {
        question: 'Kann ich den Tarif wechseln?',
        html: 'Ja, der Wechsel gilt sofort. Beim Wechsel in einen höheren Tarif wird der Unterschied für den Rest des bezahlten Monats sofort berechnet, beim Wechsel in einen niedrigeren Tarif mit der nächsten Rechnung verrechnet. Den Betrag sehen Sie vor dem Wechsel.',
      },
      {
        question: 'Bekomme ich mein Geld zurück, wenn der Tarif nicht passt?',
        html: `Innerhalb von 14 Tagen nach dem ersten Kauf eines Tarifs erhalten Sie auf Anfrage den vollen Betrag zurück, ohne Angabe von Gründen; das Abo endet dann sofort. Beantragen Sie die Erstattung bei Paddle (paddle.net, mit der E-Mail-Adresse des Kaufs) oder per E-Mail an ${mail}. Spätere Monate werden nicht anteilig erstattet. Ihr gesetzliches Widerrufsrecht bleibt unberührt. Die Einzelheiten stehen in der <a href="/refund">Erstattungsregel</a> und den <a href="/terms">Nutzungsbedingungen</a>.`,
      },
      {
        question: 'Was passiert mit meinen Daten, wenn das Abo endet?',
        html: 'Nichts wird gelöscht: Netze, Daten und Trainings bleiben erhalten, und es gelten wieder die Grenzen des kostenlosen Tarifs. Solange mehr gespeichert ist, als er vorsieht, können Sie nichts Neues hochladen.',
      },
      {
        question: 'Was passiert, wenn eine Zahlung fehlschlägt?',
        html: 'Paddle versucht es erneut. Sie behalten den Tarif währenddessen noch 7 Tage; danach gelten die Grenzen des kostenlosen Tarifs, bis die Zahlung eingegangen ist.',
      },
      {
        question: 'Brauche ich für den kostenlosen Tarif eine Kreditkarte?',
        html: 'Nein. Jedes Konto ohne Abo hat den kostenlosen Tarif, ohne Zahlungsmethode und ohne Laufzeit.',
      },
      {
        question: 'Was ist der Semesterpass?',
        html: `${passPlan.name} für ${SEMESTER_PASS.months} Monate für ${euro(SEMESTER_PASS.price)}, einmalig bezahlt und ohne Abo. Er endet von selbst; ein zweiter Pass schließt an den ersten an.`,
      },
      {
        question: 'Kann ich von monatlicher auf jährliche Zahlung wechseln?',
        html: 'Nicht bei einem laufenden Abo. Kündigen Sie zum Ende des bezahlten Zeitraums und buchen Sie den Tarif danach mit der anderen Zahlungsweise.',
      },
      {
        question: 'Wird außer dem Monatspreis noch etwas berechnet?',
        html: `Nur zusätzliche Rechenzeit, und nur, wenn Sie sie selbst einschalten (je CPU-Stunde ${overagePrices}, bis zu Ihrer Obergrenze). Die Umsatzsteuer ist in allen Preisen enthalten.`,
      },
    ],
  },
};

/** Das druckbare Preisblatt der Angebote auf Anfrage (/de/preise/angebote/). */
export const offersDe: OffersPageContent = {
  title: 'Angebote auf Anfrage – Preisblatt für Teams und Kurse | Brick DNN',
  description: `Preisblatt der Angebote von Brick DNN auf Anfrage: ein Team-Tarif zu ${euro(TEAM_ON_REQUEST.price)} pro Monat für ${TEAM_ON_REQUEST.seats} Plätze und Kurslizenzen.`,
  h1: 'Angebote auf Anfrage: Preisblatt',
  lead: `Die Tarife für eine Person (Free, Starter, Plus, Pro) werden in der App gebucht; ihre Preise stehen auf der <a href="${PRICING_PATHS.de}">Preisseite</a>. Dieses Blatt nennt die Angebote, die stattdessen per E-Mail vereinbart werden: was sie enthalten, was sie kosten und wie sie berechnet werden. Stand: ${OFFERS_DATE.de}.`,
  caption: 'Angebote auf Anfrage und ihre Preise',
  columns: ['Angebot', 'Leistungen', 'Preis'],
  offers: [
    {
      key: 'team',
      name: 'Team-Tarif',
      html: `<ul><li>Bis zu ${TEAM_ON_REQUEST.seats} Konten für die Mitglieder eines Teams oder einer Arbeitsgruppe</li><li>Rechenzeit, Speicher und Grenzen je Platz, wie im Angebot vereinbart</li><li>Netze im Team teilen, API-Token und KI-Assistenten für jedes Mitglied</li><li>Eine Rechnung im Monat für das ganze Team; Hilfe per E-Mail</li></ul>`,
      price: team,
    },
    {
      key: 'course',
      name: 'Kurslizenz',
      html: '<ul><li>Brick DNN für eine Lehrveranstaltung: Konten für die Teilnehmenden für das Semester</li><li>Rechenzeit und Speicher passend zu den Übungen des Kurses, wie im Angebot vereinbart</li></ul>',
      price:
        'Nach Angebot je Kurs, nach Zahl der Teilnehmenden und Dauer; Rechnung direkt (Kleinunternehmer nach § 19 UStG, ohne Umsatzsteuer)',
    },
  ],
  sections: [
    {
      id: 'ablauf',
      title: 'Wie ein Angebot vereinbart und berechnet wird',
      html: `<ul class="checks"><li>Schreiben Sie an ${mail}, was Sie brauchen. Sie erhalten ein schriftliches Angebot per E-Mail mit Umfang, Preis und Laufzeit; es beginnt, wenn Sie es annehmen.</li><li>Der Betreiber, Alexander Kühling, stellt die Angebote direkt in Rechnung. Als Kleinunternehmer nach § 19 UStG berechnet er keine Umsatzsteuer und weist keine aus.</li><li>Es gelten die <a href="/terms">Nutzungsbedingungen</a>, die <a href="/privacy">Datenschutzerklärung</a> und das <a href="/imprint">Impressum</a> wie für jedes Konto.</li><li>Lehre und Forschung erhalten auf Anfrage einen Nachlass.</li></ul>`,
    },
  ],
  print:
    'Drucken Sie diese Seite oder speichern Sie sie als PDF mit der Druckfunktion Ihres Browsers (Strg+P oder ⌘P).',
};
