import { useEffect, useRef, useState } from 'react';
import { IconCheck, IconChevronDown, IconGift } from '@tabler/icons-react';
import { Link, useLocation } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Center,
  Container,
  Group,
  List,
  Loader,
  Paper,
  ScrollArea,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Table,
  Text,
  ThemeIcon,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import {
  api,
  type BillingEnabled,
  type BillingInterval,
  type BillingPlan,
  type BillingState,
  type Plan,
} from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { EDITOR_PATH } from '@/components/RedirectToEditor';
import { StatusGlyph } from '@/components/status';
import { currentLanguage, currentLocale, i18n, Trans, useTranslation } from '@/i18n';
import { LegalLinks } from '@/legal/LegalLinks';
import { legalPages, useLegalInfo } from '@/legal/useLegalInfo';
import { settingsPath } from '@/settings/sections';
import { ChangePlanDialog } from './ChangePlanDialog';
import { formatDay, formatPrice, listText, planAmount, planLines } from './format';
import { offersPath, pricingPath } from './limits';
import { loadPaddle } from './paddle';
import { useBillingStatus } from './useBillingInfo';
import { useSubscribe } from './useSubscribe';

/** "17": how much less a year costs than twelve months, in percent (null: not less). */
export function yearlySaving(plan: Plan): number | null {
  if (!plan.price || !plan.price_per_year) {
    return null;
  }
  const saving = Math.round((1 - plan.price_per_year / (plan.price * 12)) * 100);
  return saving > 0 ? saving : null;
}

/** Buttons of a card: a long label ("Create a free account to choose Starter") wraps. */
const WRAP = {
  root: { height: 'auto', minHeight: 36, paddingBlock: 6 },
  label: { whiteSpace: 'normal', textAlign: 'center' },
} as const;

/** Where the comparison table is open from the start (narrower: one tap away). */
const WIDE = '(min-width: 48em)';

function PlanCard({
  plan,
  info,
  current,
  selected,
  recommended,
  interval,
  compareWith,
  action,
  onPass,
}: {
  plan: BillingPlan;
  info: BillingEnabled;
  current: boolean;
  /** The plan a limit message led here for (/pricing?plan=…). */
  selected: boolean;
  /** The plan shown as the one to start with (while none is chosen). */
  recommended: boolean;
  interval: BillingInterval;
  /** The account's own plan: lines that differ from it say what it has now. */
  compareWith: Plan | null;
  action: React.ReactNode;
  /** Buys the plan for some months, paid once (where the visitor can buy it now). */
  onPass?: () => void;
}) {
  useTranslation();
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (selected) {
      card.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [selected]);
  const free = !plan.price;
  // A plan without a yearly price is shown with its monthly one.
  const yearly = interval === 'year' && Boolean(plan.price_per_year);
  const amount = planAmount(plan, yearly ? 'year' : 'month') ?? 0;
  const currency = plan.currency ?? info.currency;
  const saving = yearly ? yearlySaving(plan) : null;
  const now = new Map<string, string | null>(
    (compareWith && !current ? planLines(compareWith) : []).map((line) => [line.key, line.amount])
  );
  const marked = selected || recommended;
  return (
    <Paper
      component="section"
      ref={card}
      withBorder
      radius="lg"
      p="lg"
      shadow={marked ? 'md' : undefined}
      aria-label={i18n.t('plans.pricing.planLabel', { name: plan.name })}
      aria-current={selected ? 'true' : undefined}
      style={
        current || marked
          ? {
              borderColor: 'var(--mantine-primary-color-filled)',
              borderWidth: marked ? 2 : 1,
            }
          : undefined
      }
    >
      <Stack gap="md" h="100%">
        <Group justify="space-between" align="center" gap="xs" wrap="nowrap" mih={26}>
          <Title order={3} size="h4">
            {plan.name}
          </Title>
          {current ? (
            <Badge>{i18n.t('ui.billing.PricingPage.yourPlan')}</Badge>
          ) : (
            recommended && <Badge>{i18n.t('plans.pricing.recommended')}</Badge>
          )}
        </Group>
        <div>
          <Text span fz={34} fw={700} lh={1.1}>
            {free ? i18n.t('ui.billing.PricingPage.free') : formatPrice(amount, currency)}
          </Text>
          {!free && (
            <Text span c="dimmed" size="sm">
              {' '}
              {yearly ? i18n.t('plans.pricing.perYear') : i18n.t('ui.billing.PricingPage.perMonth')}
            </Text>
          )}
          {yearly && (
            <Text size="xs" c="dimmed" mt={4}>
              {i18n.t('plans.pricing.perMonthEquivalent', {
                price: formatPrice(Math.round((amount / 12) * 100) / 100, currency),
              })}
              {saving !== null && ` · ${i18n.t('plans.pricing.yearlySaving', { percent: saving })}`}
            </Text>
          )}
          {interval === 'year' && !yearly && !free && (
            <Text size="xs" c="dimmed" mt={4}>
              {i18n.t('plans.pricing.yearlyOnlyMonthly')}
            </Text>
          )}
        </div>
        {action}
        <List
          size="sm"
          spacing={8}
          style={{ flex: 1 }}
          icon={
            <ThemeIcon size={18} radius="xl" variant="light">
              <IconCheck size={12} />
            </ThemeIcon>
          }
        >
          {planLines(plan, { brief: true }).map((line) => {
            const before = now.get(line.key);
            return (
              <List.Item key={line.key}>
                {line.text}
                {before && line.amount && before !== line.amount && (
                  <Text span c="dimmed" size="xs">
                    {' '}
                    {i18n.t('plans.features.now', { value: before })}
                  </Text>
                )}
              </List.Item>
            );
          })}
        </List>
        {plan.pass && (
          <Text size="xs" c="dimmed">
            {i18n.t('plans.pricing.pass', {
              price: formatPrice(plan.pass.price, currency),
              count: plan.pass.months,
            })}{' '}
            {onPass && (
              <Anchor component="button" type="button" size="xs" onClick={onPass}>
                {i18n.t('plans.pricing.passButton', { name: plan.name, count: plan.pass.months })}
              </Anchor>
            )}
          </Text>
        )}
      </Stack>
    </Paper>
  );
}

function count(value: number): string {
  return value.toLocaleString(currentLocale(), { maximumFractionDigits: 2 });
}

/** "5", "10,000" or "Unlimited" for a named limit of a plan. */
function limitCell(plan: Plan, name: string): string {
  const value = plan.limits?.[name];
  return typeof value === 'number' ? count(value) : i18n.t('plans.pricing.unlimited');
}

/** "1 CPU hour" or "15 CPU minutes": the most one training of a plan may use. */
function perRunCell(minutes: number | null): string {
  if (minutes === null) {
    return i18n.t('plans.pricing.unlimited');
  }
  return minutes >= 60 && minutes % 60 === 0
    ? i18n.t('plans.pricing.cells.hours', { count: minutes / 60, value: count(minutes / 60) })
    : i18n.t('plans.pricing.cells.minutes', { value: count(minutes) });
}

const LIMIT_ROWS = [
  'search_trials',
  'predict_file_rows',
  'external_runs_per_month',
  'collaborators',
] as const;
const SUPPORT = ['docs', 'email', 'email_preferred', 'email_1_day'] as const;

/**
 * The first column stays in view while the table scrolls sideways on a phone. The table lies on
 * the page, so the column has the page's colour (paper), not the white of cards.
 */
const STICKY = {
  position: 'sticky',
  left: 0,
  zIndex: 1,
  background: 'var(--bd-bg)',
} as const;

/**
 * Everything the plans include, as a table: compute, storage, the limits of a training, extra
 * compute, the named limits and features of the plans (only those some plan sets), what API
 * tokens and AI assistants may do, the queue and the help. Open from the start on wide
 * screens; on a phone it is one tap away below the cards.
 */
function Comparison({ info }: { info: BillingEnabled }) {
  useTranslation();
  const wide = useMediaQuery(WIDE, undefined, { getInitialValueInEffect: false });
  const [toggled, setToggled] = useState<boolean | null>(null);
  const open = toggled ?? Boolean(wide);
  const plans = info.plans;
  const unlimited = i18n.t('plans.pricing.unlimited');
  const rows: { label: string; cells: string[] }[] = [
    {
      label: i18n.t('plans.pricing.rows.compute'),
      cells: plans.map((plan) =>
        plan.cpu_hours_per_month === null
          ? unlimited
          : i18n.t('plans.pricing.cells.hours', {
              count: plan.cpu_hours_per_month,
              value: count(plan.cpu_hours_per_month),
            })
      ),
    },
    {
      label: i18n.t('plans.pricing.rows.storage'),
      cells: plans.map((plan) =>
        plan.storage_gb === null
          ? unlimited
          : i18n.t('plans.pricing.cells.storage', { value: count(plan.storage_gb) })
      ),
    },
    {
      label: i18n.t('plans.pricing.rows.perRun'),
      cells: plans.map((plan) => perRunCell(plan.cpu_minutes_per_run)),
    },
    {
      label: i18n.t('plans.pricing.rows.concurrent'),
      cells: plans.map((plan) =>
        plan.concurrent_trainings === null ? unlimited : count(plan.concurrent_trainings)
      ),
    },
  ];
  if (info.overage_billed && plans.some((plan) => plan.overage_price_per_cpu_hour !== null)) {
    rows.push({
      label: i18n.t('plans.pricing.rows.overage'),
      cells: plans.map((plan) =>
        plan.overage_price_per_cpu_hour === null
          ? '–'
          : i18n.t('plans.pricing.cells.perCpuHour', {
              price: formatPrice(plan.overage_price_per_cpu_hour, plan.currency ?? info.currency),
            })
      ),
    });
  }
  for (const name of LIMIT_ROWS) {
    if (plans.some((plan) => typeof plan.limits?.[name] === 'number')) {
      rows.push({
        label: i18n.t(`plans.pricing.rows.${name}`),
        cells: plans.map((plan) => limitCell(plan, name)),
      });
    }
  }
  const has = (feature: string) => plans.some((plan) => plan.features?.includes(feature));
  if (has('share_comparisons')) {
    rows.push({
      label: i18n.t('plans.pricing.rows.share_comparisons'),
      cells: plans.map((plan) =>
        plan.features?.includes('share_comparisons')
          ? i18n.t('plans.pricing.yes')
          : i18n.t('plans.pricing.no')
      ),
    });
  }
  // Full access on every plan, unless some plan gates it (`agent_write`).
  const gated = has('agent_write');
  rows.push({
    label: i18n.t('plans.pricing.rows.agent_write'),
    cells: plans.map((plan) =>
      !gated || plan.features?.includes('agent_write')
        ? i18n.t('plans.pricing.agents.full')
        : i18n.t('plans.pricing.agents.read')
    ),
  });
  const priorities = plans.map((plan) => plan.priority ?? 0);
  const [lowest, highest] = [Math.min(...priorities), Math.max(...priorities)];
  if (highest > lowest) {
    rows.push({
      label: i18n.t('plans.pricing.rows.queue'),
      cells: priorities.map((priority) =>
        priority === highest
          ? i18n.t('plans.pricing.queue.first')
          : priority > lowest
            ? i18n.t('plans.pricing.queue.before')
            : i18n.t('plans.pricing.queue.normal')
      ),
    });
  }
  const known = (plan: BillingPlan) => SUPPORT.find((key) => key === plan.support);
  if (plans.some(known)) {
    rows.push({
      label: i18n.t('plans.pricing.rows.support'),
      cells: plans.map((plan) => {
        const key = known(plan);
        return key ? i18n.t(`plans.pricing.support.${key}`) : '–';
      }),
    });
  }
  return (
    <section aria-labelledby="plans-compare">
      <Title order={3} size="h4">
        <UnstyledButton
          id="plans-compare"
          onClick={() => setToggled(!open)}
          aria-expanded={open}
          aria-controls="plans-compare-table"
          fz="inherit"
          fw="inherit"
        >
          <Group component="span" gap={6} wrap="nowrap">
            {i18n.t('plans.pricing.compare')}
            <IconChevronDown
              size={20}
              aria-hidden
              style={{
                transform: open ? 'rotate(180deg)' : undefined,
                transition: 'transform var(--bd-t2) var(--bd-ease)',
              }}
            />
          </Group>
        </UnstyledButton>
      </Title>
      {open && (
        // Wider than a phone: the table scrolls sideways inside its own region. What scrolls
        // is the viewport, so the keyboard has to reach that.
        <ScrollArea
          id="plans-compare-table"
          mt="sm"
          type="auto"
          viewportProps={{ tabIndex: 0, role: 'region', 'aria-labelledby': 'plans-compare' }}
        >
          <Table withTableBorder verticalSpacing="xs" miw={640} fz="sm">
            <Table.Caption>{i18n.t('plans.pricing.compareCaption')}</Table.Caption>
            <Table.Thead>
              <Table.Tr>
                <Table.Th scope="col" style={STICKY}>
                  {i18n.t('plans.pricing.plan')}
                </Table.Th>
                {plans.map((plan) => (
                  <Table.Th key={plan.key} scope="col">
                    {plan.name}
                  </Table.Th>
                ))}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {rows.map((row) => (
                <Table.Tr key={row.label}>
                  <Table.Th scope="row" fw={500} w={170} style={STICKY}>
                    {row.label}
                  </Table.Th>
                  {row.cells.map((cell, index) => (
                    <Table.Td key={plans[index].key}>{cell}</Table.Td>
                  ))}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </ScrollArea>
      )}
    </section>
  );
}

function Plans({ info }: { info: BillingEnabled }) {
  useTranslation();
  const { user, ready } = useAuth();
  const location = useLocation();
  const [state, setState] = useState<BillingState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState<BillingPlan | null>(null);
  const [chosen, setChosen] = useState<BillingInterval>('month');
  const { subscribe, busy, activating } = useSubscribe(info, setState);

  useEffect(() => {
    if (!user) {
      setState(null);
      return undefined;
    }
    const controller = new AbortController();
    api.billing
      .state(controller.signal)
      .then(setState)
      .catch((err: Error) => !controller.signal.aborted && setError(err.message));
    return () => controller.abort();
  }, [user]);

  const subscription = state?.subscription ?? null;
  const currentKey = state && !state.unlimited ? state.plan.key : null;
  const currentName = subscription?.plan_name ?? state?.plan.name ?? '';
  const selectedKey = new URLSearchParams(location.search).get('plan');
  // A subscription keeps the way it is paid: its plans are shown with those prices.
  const subscribed = Boolean(subscription && !state?.can_subscribe);
  const interval: BillingInterval = subscribed ? (subscription?.interval ?? 'month') : chosen;
  // While nothing is chosen yet (no plan of one's own, none a limit led here for): the paid
  // plan in the middle is marked as the one to start with.
  const purchasable = info.plans.filter((plan) => plan.purchasable);
  const recommendedKey =
    !selectedKey && !subscription && !state?.pass && !state?.unlimited && purchasable.length
      ? purchasable[Math.floor((purchasable.length - 1) / 2)].key
      : null;
  const savings = info.plans.map(yearlySaving).filter((saving) => saving !== null);
  const mostSaved = savings.length ? Math.max(...savings) : null;

  const action = (plan: BillingPlan): React.ReactNode => {
    // The plan a limit led here for, else the recommended one, has the main button.
    const selected = plan.key === selectedKey || plan.key === recommendedKey;
    if (!ready || (user && !state && !error)) {
      return <Button disabled>…</Button>;
    }
    if (!user) {
      // New here: an account first (it is free), then back to this plan.
      const back = { from: pricingPath(plan.purchasable ? plan.key : null) };
      return (
        <Stack gap={4}>
          <Button
            styles={WRAP}
            component={Link}
            to="/register"
            state={back}
            variant={plan.purchasable ? (selected ? 'filled' : 'light') : 'default'}
          >
            {plan.purchasable
              ? i18n.t('plans.gate.toChoose', { name: plan.name })
              : i18n.t('ui.billing.PricingPage.signUpForFree')}
          </Button>
          {plan.purchasable && (
            <Anchor component={Link} to="/login" state={back} size="xs" ta="center">
              {i18n.t('ui.billing.PricingPage.logInToChoose', { name: plan.name })}
            </Anchor>
          )}
        </Stack>
      );
    }
    if (!state || state.unlimited) {
      return null;
    }
    if (plan.key === currentKey) {
      return (
        <Button component={Link} to={settingsPath('plan')} variant="default" styles={WRAP}>
          {i18n.t('ui.billing.PricingPage.manageOnYourAccountPage')}
        </Button>
      );
    }
    if (!plan.purchasable) {
      // The free plan: where a paid one goes back to.
      return (
        <Text size="xs" c="dimmed">
          {subscription?.can_cancel
            ? i18n.t('ui.billing.PricingPage.cancelYourSubscriptionOnYour')
            : i18n.t('ui.billing.PricingPage.thePlanOfEveryAccount')}
        </Text>
      );
    }
    if (state.can_subscribe) {
      const yearly = interval === 'year' && Boolean(plan.price_per_year);
      return (
        <Button
          styles={WRAP}
          variant={selected ? 'filled' : 'light'}
          onClick={() => subscribe(plan, yearly ? 'year' : 'month')}
          loading={busy === plan.key || activating === plan.key}
          disabled={(busy !== null || activating !== null) && busy !== plan.key}
        >
          {i18n.t('ui.billing.PricingPage.choose', { name: plan.name })}
        </Button>
      );
    }
    if (subscription?.can_change_plan) {
      if (interval === 'year' && !plan.price_per_year) {
        return (
          <Text size="xs" c="dimmed">
            {i18n.t('plans.pricing.yearlyOnlyMonthly')}
          </Text>
        );
      }
      return (
        <Button
          styles={WRAP}
          variant={selected ? 'filled' : 'light'}
          onClick={() => setChanging(plan)}
        >
          {i18n.t('ui.billing.PricingPage.switchTo', { name: plan.name })}
        </Button>
      );
    }
    return (
      <Text size="xs" c="dimmed">
        {subscription?.can_reactivate
          ? i18n.t('ui.billing.PricingPage.continueYourSubscriptionOnYour')
          : i18n.t('ui.billing.PricingPage.updateYourPaymentOnYour')}
      </Text>
    );
  };

  return (
    <>
      {error && (
        <Alert icon={<StatusGlyph kind="failed" />} color="red" mb="md">
          {error}
        </Alert>
      )}
      {state?.unlimited && (
        <Alert icon={<StatusGlyph kind="done" />} color="green" mb="md">
          {i18n.t('ui.billing.PricingPage.noLimitsApplyToYour')}
        </Alert>
      )}
      {state?.pass && (
        <Text size="sm" mb="md">
          {i18n.t('plans.pricing.passUntil', {
            name: state.pass.plan_name,
            date: formatDay(state.pass.until),
          })}
        </Text>
      )}
      {activating && (
        <Alert color="blue" mb="md" icon={<StatusGlyph kind="running" />}>
          {i18n.t('ui.billing.PricingPage.paymentReceivedActivatingYourPlan')}
        </Alert>
      )}
      {info.yearly && !subscribed && (
        <Group justify="center" gap="sm" mb="lg" wrap="nowrap">
          <SegmentedControl
            radius="xl"
            aria-label={i18n.t('plans.pricing.billing')}
            value={chosen}
            onChange={(value) => setChosen(value as BillingInterval)}
            data={[
              { value: 'month', label: i18n.t('plans.pricing.monthly') },
              { value: 'year', label: i18n.t('plans.pricing.yearly') },
            ]}
          />
          {mostSaved !== null && (
            <Badge size="lg">{i18n.t('plans.pricing.yearlyUpTo', { percent: mostSaved })}</Badge>
          )}
        </Group>
      )}
      <SimpleGrid
        spacing="lg"
        cols={{ base: 1, xs: 2, lg: info.plans.length > 3 ? 4 : info.plans.length }}
      >
        {info.plans.map((plan) => (
          <PlanCard
            key={plan.key}
            plan={plan}
            info={info}
            current={plan.key === currentKey}
            selected={plan.key === selectedKey && plan.key !== currentKey}
            recommended={plan.key === recommendedKey && plan.key !== currentKey}
            interval={interval}
            compareWith={currentKey ? (state?.plan ?? null) : null}
            action={action(plan)}
            onPass={
              plan.pass && user && state?.can_subscribe && plan.key !== currentKey
                ? () => subscribe(plan, 'pass')
                : undefined
            }
          />
        ))}
      </SimpleGrid>
      {changing && (
        <ChangePlanDialog
          plan={changing}
          currentName={currentName}
          interval={interval}
          onClose={() => setChanging(null)}
          onChanged={setState}
        />
      )}
    </>
  );
}

/** The server did not answer: say so and offer to ask again (not "page not found"). */
function Failed({ retry }: { retry: () => void }) {
  useTranslation();
  return (
    <Container size="sm" py="xl">
      <Alert
        color="red"
        icon={<StatusGlyph kind="failed" />}
        title={i18n.t('plans.pricing.failed')}
      >
        <Text size="sm">{i18n.t('plans.pricing.failedText')}</Text>
        <Button size="compact-sm" variant="light" color="red" mt="xs" onClick={retry}>
          {i18n.t('plans.pricing.retry')}
        </Button>
      </Alert>
    </Container>
  );
}

/** A server that sells no plans: the page exists (links lead here), with nothing to buy. */
function NotSold() {
  useTranslation();
  const { user } = useAuth();
  return (
    <Container size="sm" py="xl">
      <Title order={1}>{i18n.t('plans.pricing.notSold')}</Title>
      <Text size="sm" mt="sm" maw={560}>
        {i18n.t('plans.pricing.notSoldText')}
      </Text>
      <Group mt="md" gap="sm">
        {user && (
          <Button component={Link} to={settingsPath('plan')} variant="light">
            {i18n.t('plans.pricing.toAccount')}
          </Button>
        )}
        <Button component={Link} to={EDITOR_PATH} variant="default">
          {i18n.t('plans.pricing.toEditor')}
        </Button>
      </Group>
      <LegalLinks mt="xl" />
    </Container>
  );
}

/**
 * /pricing: the plans of this server, what each includes and costs, and the way to buy one.
 * A server that sells none says so in a sentence, without prices.
 */
export function PricingPage() {
  useTranslation();
  const { info, failed, retry } = useBillingStatus();
  const legal = legalPages(useLegalInfo());
  // Where the operator's address is: the imprint, else the privacy policy.
  const contactPage = (['imprint', 'privacy'] as const).find((page) => legal.includes(page));
  const { search } = useLocation();
  useEffect(() => {
    // Paddle's e-mails (e.g. to pay an open invoice) link here with ?_ptxn=<transaction>:
    // Paddle.js opens the checkout for it by itself once it is loaded.
    if (info && new URLSearchParams(search).has('_ptxn')) {
      loadPaddle(info).catch(() => undefined);
    }
  }, [info, search]);
  if (info === undefined) {
    return (
      <Center h={300}>
        <Loader />
      </Center>
    );
  }
  if (info === null) {
    return failed ? <Failed retry={retry} /> : <NotSold />;
  }
  const overage = info.overage_billed && info.plans.some((p) => p.overage_price_per_cpu_hour);
  // Teams and courses: named with a contact, not sold here.
  const offers = (info.on_request ?? []).flatMap((offer) => {
    if (offer.key === 'team') {
      return offer.price && offer.seats
        ? [
            i18n.t('plans.pricing.offers.team', {
              price: formatPrice(offer.price, info.currency),
              seats: offer.seats,
            }),
          ]
        : [i18n.t('plans.pricing.offers.teamPlain')];
    }
    return offer.key === 'course' ? [i18n.t(`plans.pricing.offers.${offer.key}`)] : [];
  });
  return (
    <Container size="lg" py={{ base: 'lg', sm: 'xl' }}>
      <Stack gap="xs" align="center" ta="center" mb="xl">
        <Title order={1}>{i18n.t('ui.billing.PricingPage.plansAndPrices')}</Title>
        <Text c="dimmed" maw={600}>
          {i18n.t('ui.billing.PricingPage.buildingNetworksAndGeneratingCode')}
        </Text>
      </Stack>
      {info.environment === 'sandbox' && (
        <Alert
          color="yellow"
          mb="xl"
          icon={<StatusGlyph kind="warning" />}
          title={i18n.t('ui.billing.PricingPage.testMode')}
        >
          {i18n.t('ui.billing.PricingPage.paymentsAreSimulatedWithPaddle')}
        </Alert>
      )}
      <Stack gap={40}>
        <Plans info={info} />
        <Paper radius="lg" p="md" bg="var(--mantine-primary-color-light)">
          <Group gap="sm" wrap="nowrap" align="flex-start">
            <ThemeIcon radius="xl" size={24} aria-hidden>
              <IconGift size={14} />
            </ThemeIcon>
            <Text size="sm">{i18n.t('plans.pricing.alwaysFree')}</Text>
          </Group>
        </Paper>
        <Comparison info={info} />
        <section aria-labelledby="plans-notes">
          <Title order={3} size="h4" id="plans-notes" mb="md">
            {i18n.t('plans.pricing.goodToKnow')}
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xl" verticalSpacing="md">
            <Text size="sm">
              {info.yearly
                ? i18n.t('plans.pricing.periodPaid')
                : i18n.t('ui.billing.PricingPage.pricesArePerMonth')}
              {info.prices_include_tax && i18n.t('ui.billing.PricingPage.andIncludeVat')}
              {i18n.t('ui.billing.PricingPage.paddleChargesThemACpu')}
            </Text>
            {overage && <Text size="sm">{i18n.t('plans.pricing.overage')}</Text>}
            <Text size="sm">{i18n.t('ui.billing.PricingPage.paidPlansAreSoldBy')}</Text>
            {offers.length > 0 && (
              <Text size="sm">
                <Trans
                  i18nKey="plans.pricing.onRequest"
                  values={{ offers: listText(offers) }}
                  components={{
                    contact: contactPage ? (
                      <Anchor component={Link} to={`/${contactPage}`} size="sm" />
                    ) : (
                      <span />
                    ),
                    // The printable price sheet of these offers: a static page of the site.
                    sheet: <Anchor href={offersPath(currentLanguage())} size="sm" />,
                  }}
                />
              </Text>
            )}
            {contactPage && (
              <Text size="sm">
                <Trans
                  i18nKey="plans.pricing.education"
                  components={{
                    contact: <Anchor component={Link} to={`/${contactPage}`} size="sm" />,
                  }}
                />
              </Text>
            )}
          </SimpleGrid>
        </section>
      </Stack>
      <LegalLinks mt={48} />
    </Container>
  );
}
