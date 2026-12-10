/**
 * Every layout building block on one page, at `/__layout` during development only (`npm run
 * dev`; App.tsx leaves the route out of builds): the page templates, PageHeader, SectionCard,
 * EmptyState, ActionBar and a dialog title, in the app's theme, light and dark, for looking at
 * them and for the accessibility check. The texts are samples in English and German; they are
 * not in the app's translations.
 */
import { useEffect, useState } from 'react';
import {
  IconChartLine,
  IconCode,
  IconDownload,
  IconPlus,
  IconShare,
  IconTrash,
  IconWand,
} from '@tabler/icons-react';
import { Button, Group, Progress, SegmentedControl, SimpleGrid, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { StatusLabel } from '@/components/status';
import { useLanguage, type Language } from '@/i18n';
import { PAGE_WIDTHS } from '@/theme';
import { ActionBar, type PageAction } from './ActionBar';
import { EmptyState } from './EmptyState';
import { PageHeader } from './PageHeader';
import { PageShell, type PageTemplate } from './PageShell';
import { SectionCard } from './SectionCard';
import classes from './LayoutDemo.module.css';

const TEXT = {
  en: {
    window: 'Layout blocks · Brick DNN',
    templates: { list: 'List', detail: 'Detail', settings: 'Settings', flow: 'Flow' },
    list: {
      title: 'My networks',
      sentence: 'Your saved networks and the ones shared with you.',
      primary: 'New network',
    },
    detail: {
      back: 'All trainings of “Small CNN (MNIST)”',
      title: 'Small CNN (MNIST) · Training 3',
      status: 'Completed',
      when: '2 h ago',
      meta: 'MNIST · 6 epochs · 2 min 22 s · 4.8 CPU min',
    },
    settings: { title: 'Settings', sentence: 'Your account, plan and the agents you connected.' },
    flow: {
      title: 'Train “Small CNN (MNIST)”',
      sentence: 'Three steps: data, settings, check and start.',
      primary: 'Next',
    },
    shell: {
      title: 'PageShell',
      why: 'Five templates, one left edge. Margins 32 px (phones 16 px), 32 px above the content, 64 px below it.',
      template: 'Template',
      width: (px: number) => `This page is a ${px} px wide template.`,
    },
    card: {
      title: 'SectionCard',
      why: 'White on paper, hairline, faint shadow. A head with title, one sentence and one action on the right; an optional foot.',
      plan: 'Plan & usage',
      planText: 'Free plan · resets on 1 January',
      compare: 'Compare plans',
      compute: 'Compute',
      computeValue: '10 of 60 CPU min',
      storage: 'Storage',
      storageValue: '9.6 MB of 512 MB',
      left: '≈ 12 trainings like the MNIST CNN left',
      budget: 'Set a budget',
      danger: 'Delete account',
      dangerText: 'Deletes your networks, data and trainings. This cannot be undone.',
      dangerAction: 'Delete account …',
    },
    empty: {
      title: 'EmptyState',
      why: 'Empty always leads to the next step: a line drawing, a title in the display face, one sentence, one action.',
      none: 'No network saved yet',
      noneText: 'Start with an example and train it in two minutes.',
      noneAction: 'Start with an example',
      how: 'How does it work?',
      error: 'Trainings not loaded',
      errorText: 'The server did not answer.',
      retry: 'Try again',
    },
    bar: {
      title: 'ActionBar',
      why: 'The primary action first, ⋯ at the end. On phones the sticky bar floats above the bottom edge.',
      label: 'Actions of the training',
      predict: 'Predict',
      weights: 'Weights (.pt)',
      code: 'Code (.py)',
      load: 'Load into the editor',
      compare: 'Compare',
      share: 'Share',
      delete: 'Delete',
    },
    dialog: {
      title: 'Dialog',
      why: 'Dialog titles are set in the display face, 22 px.',
      open: 'Open a dialog',
      heading: 'Delete “Training 3”?',
      body: 'Metrics, weights and log of this training are deleted. The network stays.',
      confirm: 'Delete “Training 3”',
      cancel: 'Cancel',
    },
  },
  de: {
    window: 'Layout-Bausteine · Brick DNN',
    templates: { list: 'Liste', detail: 'Detail', settings: 'Einstellungen', flow: 'Ablauf' },
    list: {
      title: 'Meine Netze',
      sentence: 'Ihre gespeicherten Netze und die, die mit Ihnen geteilt sind.',
      primary: 'Neues Netz',
    },
    detail: {
      back: 'Alle Trainings von „Small CNN (MNIST)“',
      title: 'Small CNN (MNIST) · Training 3',
      status: 'Fertig',
      when: 'vor 2 Std.',
      meta: 'MNIST · 6 Epochen · 2 Min. 22 s · 4,8 CPU-Min.',
    },
    settings: {
      title: 'Einstellungen',
      sentence: 'Ihr Konto, Ihr Tarif und die Agenten, die Sie verbunden haben.',
    },
    flow: {
      title: 'Training „Small CNN (MNIST)“',
      sentence: 'Drei Schritte: Daten, Einstellungen, prüfen und starten.',
      primary: 'Weiter',
    },
    shell: {
      title: 'PageShell',
      why: 'Fünf Vorlagen, eine linke Kante. Ränder 32 px (Telefon 16 px), 32 px über dem Inhalt, 64 px darunter.',
      template: 'Vorlage',
      width: (px: number) => `Diese Seite ist eine Vorlage mit ${px} px Breite.`,
    },
    card: {
      title: 'SectionCard',
      why: 'Weiß auf Papier, Haarlinie, leiser Schatten. Kopf mit Titel, einem Satz und einer Aktion rechts; optional ein Fuß.',
      plan: 'Tarif & Verbrauch',
      planText: 'Free-Tarif · setzt sich am 1. Januar zurück',
      compare: 'Tarife vergleichen',
      compute: 'Rechenzeit',
      computeValue: '10 von 60 CPU-Min.',
      storage: 'Speicher',
      storageValue: '9,6 MB von 512 MB',
      left: '≈ 12 Trainings wie das MNIST-CNN übrig',
      budget: 'Budget festlegen',
      danger: 'Konto löschen',
      dangerText: 'Löscht Ihre Netze, Daten und Trainings. Das lässt sich nicht rückgängig machen.',
      dangerAction: 'Konto löschen …',
    },
    empty: {
      title: 'EmptyState',
      why: 'Leer führt immer zum nächsten Schritt: eine Strichzeichnung, ein Titel in der Display-Schrift, ein Satz, eine Aktion.',
      none: 'Noch kein Netz gespeichert',
      noneText: 'Beginnen Sie mit einem Beispiel und trainieren Sie es in zwei Minuten.',
      noneAction: 'Mit einem Beispiel beginnen',
      how: 'Wie geht das?',
      error: 'Trainings nicht geladen',
      errorText: 'Der Server hat nicht geantwortet.',
      retry: 'Erneut versuchen',
    },
    bar: {
      title: 'ActionBar',
      why: 'Die Hauptaktion zuerst, ⋯ am Ende. Auf dem Telefon schwebt die feste Leiste über dem unteren Rand.',
      label: 'Aktionen des Trainings',
      predict: 'Vorhersagen',
      weights: 'Gewichte (.pt)',
      code: 'Code (.py)',
      load: 'Ins Netz laden',
      compare: 'Vergleichen',
      share: 'Teilen',
      delete: 'Löschen',
    },
    dialog: {
      title: 'Dialog',
      why: 'Dialog-Titel stehen in der Display-Schrift, 22 px.',
      open: 'Dialog öffnen',
      heading: '„Training 3“ löschen?',
      body: 'Kennzahlen, Gewichte und Protokoll dieses Trainings werden gelöscht. Das Netz bleibt erhalten.',
      confirm: '„Training 3“ löschen',
      cancel: 'Abbrechen',
    },
  },
} satisfies Record<Language, unknown>;

type Texts = (typeof TEXT)['en'];

const TEMPLATES: PageTemplate[] = ['list', 'detail', 'settings', 'flow'];

/** The demo does nothing when its buttons are pressed. */
function nothing() {}

/** A part of the sheet: what a block is for, and the block. */
function Specimen({
  title,
  why,
  children,
}: {
  title: string;
  why: string;
  children: React.ReactNode;
}) {
  return (
    <section className={classes.specimen}>
      <h2 className={classes.label}>{title}</h2>
      <p className={classes.why}>{why}</p>
      {children}
    </section>
  );
}

function Header({ template, t }: { template: PageTemplate; t: Texts }) {
  switch (template) {
    case 'detail':
      return (
        <PageHeader
          back={{ label: t.detail.back, to: '/runs' }}
          title={t.detail.title}
          status={
            <StatusLabel kind="done" size="md" detail={t.detail.when}>
              {t.detail.status}
            </StatusLabel>
          }
          meta={t.detail.meta}
        />
      );
    case 'settings':
      return <PageHeader title={t.settings.title} sentence={t.settings.sentence} />;
    case 'flow':
      return (
        <PageHeader
          title={t.flow.title}
          sentence={t.flow.sentence}
          primary={{ label: t.flow.primary, onClick: nothing }}
        />
      );
    default:
      return (
        <PageHeader
          title={t.list.title}
          sentence={t.list.sentence}
          primary={{ label: t.list.primary, icon: <IconPlus size={16} />, onClick: nothing }}
        />
      );
  }
}

export function LayoutDemo() {
  const language = useLanguage();
  const t: Texts = TEXT[language];
  const [template, setTemplate] = useState<PageTemplate>('list');

  useEffect(() => {
    document.title = t.window;
  }, [t.window]);

  const predict: PageAction = {
    label: t.bar.predict,
    icon: <IconWand size={16} />,
    onClick: nothing,
  };
  const secondary: PageAction[] = [
    { label: t.bar.weights, icon: <IconDownload size={16} />, onClick: nothing },
    { label: t.bar.code, icon: <IconCode size={16} />, onClick: nothing },
    { label: t.bar.load, onClick: nothing },
  ];
  const more: PageAction[] = [
    { label: t.bar.compare, icon: <IconChartLine size={16} />, onClick: nothing },
    { label: t.bar.share, icon: <IconShare size={16} />, onClick: nothing },
    { label: t.bar.delete, icon: <IconTrash size={16} />, onClick: nothing, danger: true },
  ];

  const openDialog = () =>
    modals.openConfirmModal({
      title: t.dialog.heading,
      children: <Text size="sm">{t.dialog.body}</Text>,
      labels: { confirm: t.dialog.confirm, cancel: t.dialog.cancel },
      confirmProps: { color: 'red' },
    });

  return (
    <PageShell template={template}>
      <Header template={template} t={t} />
      <div className={classes.sheet}>
        <Specimen title={t.shell.title} why={t.shell.why}>
          <SegmentedControl
            aria-label={t.shell.template}
            value={template}
            onChange={(value) => setTemplate(value as PageTemplate)}
            data={TEMPLATES.map((value) => ({ value, label: t.templates[value] }))}
          />
          <Text size="xs" c="dimmed" mt={8}>
            {t.shell.width(PAGE_WIDTHS[template])}
          </Text>
        </Specimen>

        <Specimen title={t.bar.title} why={t.bar.why}>
          {/* The page's actions: floating on phones where the header has no primary action. */}
          <ActionBar
            aria-label={t.bar.label}
            primary={predict}
            secondary={secondary}
            more={more}
            sticky={template === 'detail'}
          />
        </Specimen>

        <Specimen title={t.card.title} why={t.card.why}>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" className={classes.cards}>
            <SectionCard
              order={3}
              title={t.card.plan}
              description={t.card.planText}
              action={
                <Button variant="default" size="sm">
                  {t.card.compare}
                </Button>
              }
              footer={
                <>
                  <Text size="sm" c="dimmed">
                    {t.card.left}
                  </Text>
                  <Button variant="subtle" size="compact-sm">
                    {t.card.budget}
                  </Button>
                </>
              }
            >
              <div className={classes.meters}>
                <Meter label={t.card.compute} value={t.card.computeValue} share={10 / 60} />
                <Meter label={t.card.storage} value={t.card.storageValue} share={9.6 / 512} />
              </div>
            </SectionCard>
            <SectionCard
              order={3}
              tone="danger"
              title={t.card.danger}
              description={t.card.dangerText}
              action={
                <Button variant="outline" color="red" size="sm">
                  {t.card.dangerAction}
                </Button>
              }
            />
          </SimpleGrid>
        </Specimen>

        <Specimen title={t.empty.title} why={t.empty.why}>
          <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
            <EmptyState
              withBorder
              order={3}
              title={t.empty.none}
              text={t.empty.noneText}
              action={<Button size="sm">{t.empty.noneAction}</Button>}
              secondary={
                <Button variant="subtle" size="sm">
                  {t.empty.how}
                </Button>
              }
            />
            <EmptyState
              withBorder
              order={3}
              art="error"
              title={t.empty.error}
              text={t.empty.errorText}
              action={
                <Button variant="default" size="sm">
                  {t.empty.retry}
                </Button>
              }
            />
          </SimpleGrid>
        </Specimen>

        <Specimen title={t.dialog.title} why={t.dialog.why}>
          <Group>
            <Button variant="default" size="sm" onClick={openDialog}>
              {t.dialog.open}
            </Button>
          </Group>
        </Specimen>
      </div>
    </PageShell>
  );
}

/** A value with a thin meter under it (design concept 4.7). */
function Meter({ label, value, share }: { label: string; value: string; share: number }) {
  return (
    <div>
      <Group justify="space-between" gap="xs" mb={6}>
        <Text size="sm">{label}</Text>
        <Text size="sm" fw={600} className={classes.value}>
          {value}
        </Text>
      </Group>
      <Progress value={share * 100} size="sm" aria-label={label} />
    </div>
  );
}
