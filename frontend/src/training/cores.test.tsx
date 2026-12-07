/** The cores of a training beside its CPU time: why CPU minutes grow faster than the clock. */
import { render, screen, userEvent } from '@test-utils';
import { coresText as estimateCores } from '@/usage/CostEstimate';
import { detail } from './fixtures';
import { coresText, CpuTime } from './runParts';

const usage = { cpu_minutes: 9.8, limit_cpu_minutes: 15, estimated_cpu_minutes: 24.6 };

it('names the cores of a run and of a planned training', () => {
  expect(coresText(4)).toBe('4 cores');
  expect(coresText(1)).toBe('1 core');
  expect(coresText(null)).toBeNull();
  expect(coresText(undefined)).toBeNull();
  const estimate = { cpu_minutes: 2, cores: 4 } as never;
  expect(estimateCores({ estimate })).toBe('Uses 4 cores: 1 minute of training = 4 CPU minutes.');
  expect(estimateCores({ estimate: { cpu_minutes: 2 } as never })).toBeNull();
});

it('shows cores, elapsed time and CPU time, and explains them', async () => {
  const run = detail({ usage: { ...usage, cores: 4, stop_reason: null } });
  render(<CpuTime run={run} elapsed={150} />);
  expect(screen.getByText('4 cores · 2 min 30 s elapsed · 9.8 of 15 CPU min')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: /CPU time/ }));
  expect(
    await screen.findByText(/on 4 cores, a minute of training is up to 4 CPU minutes/)
  ).toBeInTheDocument();
});

it('keeps the old line without cores (older servers, queued runs)', () => {
  const run = detail({ usage: { ...usage, stop_reason: null } });
  render(<CpuTime run={run} elapsed={150} />);
  expect(screen.getByText('2 min 30 s · 9.8 of 15 CPU min')).toBeInTheDocument();
  expect(screen.queryByRole('button')).toBeNull();
});
