import { useEffect, useState } from 'react';
import { IconExternalLink } from '@tabler/icons-react';
import { Alert, Badge, Button, Group, Loader, Modal, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, type BillingEnabled, type BillingState, type BillingSubscription } from '@/api';
import { StatusGlyph, StatusLabel, type StatusKind } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { useOpenedAfterMount } from '@/motion';
import { formatDay, priceFor } from './format';

const STATUS: Record<string, { label: string; kind: StatusKind }> = {
  active: {
    get label() {
      return i18n.t('ui.billing.PlanSection.active');
    },
    kind: 'done',
  },
  trialing: {
    get label() {
      return i18n.t('ui.billing.PlanSection.trial');
    },
    kind: 'done',
  },
  past_due: {
    get label() {
      return i18n.t('ui.billing.PlanSection.paymentFailed');
    },
    kind: 'failed',
  },
  paused: {
    get label() {
      return i18n.t('ui.billing.PlanSection.paused');
    },
    kind: 'warning',
  },
  canceled: {
    get label() {
      return i18n.t('ui.billing.PlanSection.ended');
    },
    kind: 'stopped',
  },
};

/** One sentence on what happens next with the subscription. */
function nextStep(subscription: BillingSubscription, price: string): string {
  const name = subscription.plan_name ?? 'your plan';
  if (subscription.status === 'canceled') {
    return i18n.t('ui.billing.PlanSection.yourSubscriptionEndedNothingWas', {
      name,
      value: subscription.ended_at
        ? i18n.t('ui.billing.PlanSection.on', { ended_at: formatDay(subscription.ended_at) })
        : '',
    });
  }
  if (subscription.ends_at) {
    return i18n.t('ui.billing.PlanSection.cancelledYouKeepUntilAfter', {
      name,
      ends_at: formatDay(subscription.ends_at),
    });
  }
  if (subscription.status === 'past_due') {
    return subscription.grace_until
      ? i18n.t('ui.billing.PlanSection.theLastPaymentDidNot', {
          name,
          grace_until: formatDay(subscription.grace_until),
        })
      : i18n.t('ui.billing.PlanSection.theLastPaymentDidNot2');
  }
  if (subscription.status === 'paused') {
    return i18n.t('ui.billing.PlanSection.yourSubscriptionIsPausedThe');
  }
  return subscription.renews_at
    ? i18n.t('ui.billing.PlanSection.renewsOn', {
        renews_at: formatDay(subscription.renews_at),
        value: price && i18n.t('ui.billing.PlanSection.for', { price }),
      })
    : '';
}

/** Opens Paddle's customer portal in a new tab (the link is made on request). */
async function openPortal(): Promise<void> {
  // Opened before the request, so that the browser does not block it as a pop-up.
  const tab = window.open('', '_blank');
  try {
    const { url } = await api.billing.portal();
    if (tab) {
      tab.opener = null;
      tab.location.href = url;
    } else {
      window.location.assign(url);
    }
  } catch (err) {
    tab?.close();
    throw err;
  }
}

function CancelDialog({
  subscription,
  onClose,
  onCancelled,
}: {
  subscription: BillingSubscription;
  onClose: () => void;
  onCancelled: (state: BillingState) => void;
}) {
  // Mounted when it opens: it comes in all the same (motion.ts).
  const shown = useOpenedAfterMount(true);
  useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const name = subscription.plan_name ?? 'your plan';
  const until = subscription.current_period_end;

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const state = await api.billing.cancel();
      notifications.show({
        color: 'green',
        message: i18n.t('ui.billing.PlanSection.yourSubscriptionWasCancelled'),
      });
      onCancelled(state);
      onClose();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  return (
    <Modal
      opened={shown}
      onClose={onClose}
      title={i18n.t('ui.billing.PlanSection.cancelYourSubscription')}
      closeOnClickOutside={!busy}
    >
      <Stack gap="sm">
        <Text size="sm">
          {i18n.t('ui.billing.PlanSection.afterThatTheLimitsOf', {
            value: until
              ? i18n.t('ui.billing.PlanSection.youKeepUntilTheEnd', {
                  name,
                  until: formatDay(until),
                })
              : i18n.t('ui.billing.PlanSection.yourSubscriptionEndsAndNo'),
          })}
        </Text>
        {error && (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            {error}
          </Alert>
        )}
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={onClose} disabled={busy}>
            {i18n.t('ui.billing.PlanSection.keep', { name })}
          </Button>
          <Button color="red" onClick={cancel} loading={busy}>
            {i18n.t('ui.billing.PlanSection.cancelSubscription')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

/**
 * "Billing" in the settings (Plan & usage): the plan and the state of its subscription, the
 * customer portal for the payment method and invoices, cancelling and continuing. Only
 * rendered on a server that sells plans.
 */
export function PlanSection({ info }: { info: BillingEnabled }) {
  useTranslation();
  const [state, setState] = useState<BillingState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState<'reactivate' | 'portal' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.billing
      .state(controller.signal)
      .then(setState)
      .catch((err: Error) => !controller.signal.aborted && setError(err.message));
    return () => controller.abort();
  }, []);

  if (error) {
    return (
      <Alert color="red" icon={<StatusGlyph kind="failed" />}>
        {error}
      </Alert>
    );
  }
  if (!state) {
    return <Loader size="sm" />;
  }

  const run = async (what: 'reactivate' | 'portal', action: () => Promise<void>) => {
    setBusy(what);
    try {
      await action();
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const reactivate = () =>
    run('reactivate', async () => {
      setState(await api.billing.reactivate());
      notifications.show({
        color: 'green',
        message: i18n.t('ui.billing.PlanSection.yourSubscriptionContinues'),
      });
    });

  const { plan, subscription, unlimited } = state;
  const paid = info.plans.find((p) => p.key === subscription?.plan);
  const price = paid ? priceFor(paid, subscription?.interval ?? 'month', info.currency) : '';
  const badge = subscription ? STATUS[subscription.status] : undefined;
  const bought = state.pass ?? null;
  const warn = subscription?.status === 'past_due' || subscription?.status === 'paused';

  return (
    <Stack gap="sm">
      <Group gap="xs" wrap="wrap">
        <Text size="sm" fw={600}>
          {unlimited
            ? i18n.t('ui.billing.PlanSection.noPlanNeeded')
            : i18n.t('ui.billing.PlanSection.plan', { name: plan.name })}
        </Text>
        {subscription && badge && subscription.status !== 'canceled' && (
          <StatusLabel kind={subscription.ends_at ? 'stopped' : badge.kind}>
            {subscription.ends_at ? i18n.t('ui.billing.PlanSection.cancelled') : badge.label}
          </StatusLabel>
        )}
        {info.environment === 'sandbox' && (
          <Badge>{i18n.t('ui.billing.PlanSection.testMode')}</Badge>
        )}
      </Group>

      {unlimited ? (
        <Text size="sm" c="dimmed">
          {i18n.t('ui.billing.PlanSection.noLimitsApplyToYour')}
        </Text>
      ) : subscription ? (
        warn ? (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            {nextStep(subscription, price)}
          </Alert>
        ) : (
          <Text size="sm" c="dimmed">
            {nextStep(subscription, price)}
          </Text>
        )
      ) : bought ? (
        // A plan bought for some months: it ends by itself, nothing to cancel.
        <Text size="sm" c="dimmed">
          {i18n.t('plans.pricing.passUntil', {
            name: bought.plan_name,
            date: formatDay(bought.until),
          })}
        </Text>
      ) : (
        <Text size="sm" c="dimmed">
          {i18n.t('ui.billing.PlanSection.youAreOnTheFree')}
        </Text>
      )}

      {/* Choosing or changing the plan is the section's primary action ("Compare plans",
          the pricing page), in its head; what is left here manages the subscription. */}
      {!unlimited &&
        (subscription?.can_reactivate || state.has_billing_profile || subscription?.can_cancel) && (
          <Group gap="sm" wrap="wrap">
            {subscription?.can_reactivate && (
              <Button variant="default" onClick={reactivate} loading={busy === 'reactivate'}>
                {i18n.t('ui.billing.PlanSection.continueSubscription')}
              </Button>
            )}
            {state.has_billing_profile && (
              <Button
                variant="default"
                rightSection={<IconExternalLink size={14} />}
                loading={busy === 'portal'}
                onClick={() => run('portal', openPortal)}
              >
                {i18n.t('ui.billing.PlanSection.paymentMethodAndInvoices')}
              </Button>
            )}
            {subscription?.can_cancel && (
              <Button variant="subtle" color="red" onClick={() => setCancelling(true)}>
                {i18n.t('ui.billing.PlanSection.cancelSubscription')}
              </Button>
            )}
          </Group>
        )}
      <Text size="xs" c="dimmed">
        {i18n.t('ui.billing.PlanSection.paidPlansAreSoldBy')}
        {state.has_billing_profile &&
          i18n.t('ui.billing.PlanSection.paymentMethodAndInvoicesOpens')}
      </Text>

      {cancelling && subscription && (
        <CancelDialog
          subscription={subscription}
          onClose={() => setCancelling(false)}
          onCancelled={setState}
        />
      )}
    </Stack>
  );
}
