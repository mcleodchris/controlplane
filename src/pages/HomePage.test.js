// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { auth } from '../lib/utils/auth.js';
import { HomePage } from './HomePage.js';

const run = (number, status) => ({
  number, status,
  url: `https://github.com/owner/site/actions/runs/${number}`,
  updatedAt: '2026-12-26T12:00:00Z',
});
const blog = { current: run(12, 'in_progress'), latest: run(11, 'failure') };
const photos = { current: null, latest: run(8, 'success') };
const card = () => document.querySelector('.site-builds');
const states = () => [...card().querySelectorAll('.build-state')].map(el => el.textContent);
const refresh = () => card().querySelector('button');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-26T12:05:00Z'));
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ blog, photos })));
  auth.setToken('test-token');
});

afterEach(() => {
  HomePage.destroy();
  document.body.replaceChildren();
  auth.clearToken();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('shows the active build and previous outcome with links to each GitHub run', async () => {
  HomePage.render(document.body);
  expect(card().textContent).toContain('Checking builds');
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/builds$/), expect.objectContaining({
    method: 'GET', headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
  }));
  expect(states()).toEqual(['Running', 'Passed']);
  expect(card().textContent).toContain('Failed');
  expect(card().querySelector('time').textContent).toBe('5 minutes ago');
  expect([...card().querySelectorAll('a')].map(link => link.href)).toEqual([
    blog.current.url, blog.latest.url, photos.latest.url,
  ]);
  const link = card().querySelector('a');
  link.focus();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(document.activeElement).toBe(link);
  expect(card().querySelector('time').textContent).toBe('6 minutes ago');
});

it('polls sooner during a build, pauses in hidden tabs and stops when leaving the dashboard', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  fetch.mockResolvedValueOnce(Response.json({ blog: { current: run(12, 'queued') }, photos }));
  HomePage.render(document.body);
  await vi.advanceTimersByTimeAsync(14_999);
  expect(states()).toEqual(['Queued', 'Passed']);
  fetch.mockResolvedValueOnce(Response.json({ blog: { latest: run(12, 'cancelled') }, photos }));
  await vi.advanceTimersByTimeAsync(1);
  expect(states()).toEqual(['Cancelled', 'Passed']);
  await vi.advanceTimersByTimeAsync(29_999);
  expect(fetch).toHaveBeenCalledTimes(2);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch).toHaveBeenCalledTimes(2);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(0);
  expect(states()).toEqual(['Running', 'Passed']);
  HomePage.destroy();
  document.dispatchEvent(new Event('visibilitychange'));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('distinguishes no runs from outages and lets the user retry without leaving the page', async () => {
  fetch.mockResolvedValueOnce(Response.json({ blog: null, photos: { current: null, latest: null } }))
    .mockRejectedValueOnce(new Error('Offline'));
  HomePage.render(document.body);
  await vi.advanceTimersByTimeAsync(0);
  expect(states()).toEqual(['Unavailable', 'No builds yet']);
  refresh().click();
  await vi.advanceTimersByTimeAsync(0);
  expect(states()).toEqual(['Unavailable', 'Unavailable']);
  refresh().click();
  await vi.advanceTimersByTimeAsync(0);
  expect(states()).toEqual(['Running', 'Passed']);
});

it('respects longer GitHub refresh intervals', async () => {
  fetch.mockResolvedValueOnce(Response.json({ blog, photos, refreshAfterSeconds: 150 }));
  HomePage.render(document.body);
  await vi.advanceTimersByTimeAsync(149_999);
  expect(card().querySelector('.build-next-check').hidden).toBe(false);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(card().querySelector('.build-next-check').hidden).toBe(true);
});

it('prevents overlapping requests and aborts an outstanding check on navigation', async () => {
  const pending = Promise.withResolvers();
  fetch.mockReturnValueOnce(pending.promise);
  HomePage.render(document.body);
  refresh().click();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(fetch).toHaveBeenCalledTimes(1);
  HomePage.destroy();
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  pending.resolve(Response.json({ blog, photos }));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(states()).toEqual([]);
});
