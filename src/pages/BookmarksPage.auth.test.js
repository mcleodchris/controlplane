// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { router } from '../lib/router/router.js';
import { Toast } from '../components/common/Toast.js';

const bookmarkForm = () => document.querySelector('#bookmark-form');

function pasteUrl(value) {
  const { url } = bookmarkForm().elements;
  url.value = value;
  url.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
}

async function signIn() {
  fetch.mockResolvedValueOnce(Response.json({ valid: true }));
  document.querySelector('#token').value = 'test-token';
  document.querySelector('#login-form').requestSubmit();
  await vi.waitFor(() => expect(document.querySelector('#logout-btn')).toBeTruthy());
}

beforeAll(async () => {
  const app = document.createElement('div');
  app.id = 'app';
  document.body.append(app);
  await import('../main.js');
});

beforeEach(async () => {
  vi.stubGlobal('fetch', vi.fn());
  await signIn();
  router.navigate('/bookmarks');
  fetch.mockClear();
});

afterEach(() => {
  Toast.dismiss();
  document.querySelector('#logout-btn')?.click();
  vi.unstubAllGlobals();
});

it.each(['publish', 'title lookup'])('restores the interrupted form after a 401 during %s', async action => {
  const form = bookmarkForm();
  const draft = {
    url: 'https://example.org/article',
    title: ' My title ',
    comment: '    # example\n',
    tags: ' reading, web ',
    date: '2026-06-10T15:30',
  };
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
  // Include edits made while a title lookup is still pending.
  for (const [name, value] of Object.entries(draft)) {
    if (action === 'title lookup' && name === 'url') {
      pasteUrl(value);
      continue;
    }
    form.elements[name].value = value;
    form.elements[name].dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (action === 'publish') form.requestSubmit();

  await vi.waitFor(() => expect(document.querySelector('#login-form')).toBeTruthy());
  expect(form.isConnected).toBe(false);
  await signIn();
  expect(router.getCurrentPath()).toBe('/bookmarks');
  const restored = bookmarkForm();
  expect(Object.fromEntries(new FormData(restored))).toEqual(draft);
  expect(restored.querySelector('#bookmark-path').textContent).toContain('/bookmarks/my-title/');
  expect(fetch).toHaveBeenCalledTimes(2); // Interrupted request and login only.

  if (action === 'publish') {
    fetch.mockResolvedValueOnce(new Response(null, { status: 202 }));
    restored.requestSubmit();
    await vi.waitFor(() => expect(restored.querySelector('[role=status]').textContent).toContain('Bookmark saved'));
  } else {
    restored.querySelector('[type=reset]').click();
  }
  router.navigate('/');
  router.navigate('/bookmarks');
  for (const value of new FormData(bookmarkForm()).values()) expect(value).toBe('');
});

it('keeps login usable and restores the latest URL when two lookups expire together', async () => {
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
  pasteUrl('https://example.org/first');
  pasteUrl('https://example.org/latest');

  await vi.waitFor(() => expect(document.querySelector('#login-form')).toBeTruthy());
  await signIn();
  expect(bookmarkForm().elements.url.value).toBe('https://example.org/latest');
  expect(bookmarkForm().elements.title.value).toBe('');
  expect(fetch).toHaveBeenCalledTimes(3);
});

it('does not restore a bookmark after an explicit logout', async () => {
  bookmarkForm().elements.comment.value = 'Unsent comment';
  document.querySelector('#logout-btn').click();
  await signIn();
  expect(router.getCurrentPath()).toBe('/');
  router.navigate('/bookmarks');
  expect(bookmarkForm().elements.comment.value).toBe('');
});
