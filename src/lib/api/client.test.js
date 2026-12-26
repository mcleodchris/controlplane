// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { auth } from '../utils/auth.js';
import { apiClient } from './client.js';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  auth.clearToken();
});

it('skips the auth check when no token is stored', async () => {
  await expect(apiClient.checkAuth()).resolves.toBe(false);
  expect(fetch).not.toHaveBeenCalled();
});

it('validates the stored token and keeps it when valid', async () => {
  auth.setToken('test-token');
  fetch.mockResolvedValueOnce(Response.json({ valid: true }));

  await expect(apiClient.checkAuth()).resolves.toBe(true);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/authcheck$/), expect.objectContaining({
    method: 'POST',
    headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
  }));
  expect(auth.getToken()).toBe('test-token');
});

it('clears an expired remembered token when the auth check returns 401', async () => {
  auth.setToken('expired-token', true);
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));

  await expect(apiClient.checkAuth()).resolves.toBe(false);
  expect(auth.getToken()).toBeNull();
});
