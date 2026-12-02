import { afterEach, describe, expect, test, vi } from 'vitest';
import { api } from '@/api';
import { forgetSignupSource, rememberSignupSource, signupSource } from './signupSource';

const request = vi.hoisted(() =>
  vi.fn(async (_path: string, _options: { body?: unknown }) => ({}))
);
vi.mock('@/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/client')>()),
  request,
}));

afterEach(() => {
  sessionStorage.clear();
  request.mockClear();
});

describe('the page a sign-up came from', () => {
  test('a known ?src= is remembered for the tab until it is forgotten', () => {
    rememberSignupSource('?example=mlp&src=agents');
    expect(signupSource()).toBe('agents');
    forgetSignupSource();
    expect(signupSource()).toBeNull();
  });

  test('unknown values and addresses without src are ignored', () => {
    rememberSignupSource('?src=newsletter');
    rememberSignupSource('');
    expect(signupSource()).toBeNull();
    rememberSignupSource('?src=home');
    rememberSignupSource('?src=somewhere');
    expect(signupSource()).toBe('home');
  });

  test('a stored value that is not a known page is not used', () => {
    sessionStorage.setItem('brickdnn:signup-source', 'tracking-id-123');
    expect(signupSource()).toBeNull();
  });

  test('the sign-up sends it, and only when there is one', async () => {
    await api.register('grace', 'grace@example.com', 'a-long-password');
    expect(request.mock.calls[0][1].body).not.toHaveProperty('source');

    rememberSignupSource('?src=agents');
    await api.register('grace', 'grace@example.com', 'a-long-password');
    expect(request.mock.calls[1][1].body).toMatchObject({ source: 'agents' });
  });
});
