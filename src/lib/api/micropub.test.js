// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { auth } from '../utils/auth.js';
import { micropubApi } from './micropub.js';

const bookmark = { url: 'https://example.org/posts?id=1#intro', name: 'An introduction' };
const location = 'https://chrismcleod.dev/bookmarks/an-introduction/';

beforeEach(() => {
  auth.setToken('test-token');
  vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  auth.clearToken();
});

it('requests an editable title through authenticated Mage without publishing', async () => {
  fetch.mockResolvedValueOnce(Response.json({ title: ' An\n introduction ' }));
  await expect(micropubApi.fetchBookmarkTitle(bookmark.url)).resolves.toBe('An introduction');
  expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/micropub\/bookmark-title$/), expect.objectContaining({
    method: 'POST',
    headers: expect.objectContaining({ Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }),
    body: JSON.stringify({ url: bookmark.url }),
  }));
});

it('returns an empty suggestion when the page title is missing', async () => {
  fetch.mockResolvedValueOnce(Response.json({ title: null }));
  await expect(micropubApi.fetchBookmarkTitle(bookmark.url)).resolves.toBe('');
});

it('posts an authenticated Micropub bookmark with optional fields and prefers Location', async () => {
  fetch.mockResolvedValueOnce(Response.json({ url: 'https://example.org/other' }, {
    status: 202, headers: { Location: location },
  }));
  const published = '2026-06-04T13:15:00.000Z';
  const result = await micropubApi.createBookmark({
    ...bookmark, content: 'A **good** read.', tags: ['web', 'design'], published,
  });

  expect(fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/\/micropub$/), expect.objectContaining({
    method: 'POST',
    headers: expect.objectContaining({ Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }),
  }));
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
    type: ['h-entry'],
    properties: {
      'bookmark-of': [bookmark.url],
      name: [bookmark.name],
      content: ['A **good** read.'],
      category: ['web', 'design'],
      published: [published],
    },
  });
  expect(result).toEqual({ accepted: true, location });
});

it('omits empty fields and uses the JSON URL when Location is unavailable', async () => {
  fetch.mockResolvedValueOnce(Response.json({ url: location }, { status: 202 }));
  const result = await micropubApi.createBookmark({ ...bookmark, content: '', tags: [] });
  expect(JSON.parse(fetch.mock.calls[0][1].body).properties).toEqual({
    'bookmark-of': [bookmark.url], name: [bookmark.name],
  });
  expect(result).toEqual({ accepted: true, location });
});

it('accepts an empty 202 even if the response advertises JSON', async () => {
  fetch.mockResolvedValueOnce(new Response(null, { status: 202, headers: { 'Content-Type': 'application/json' } }));
  await expect(micropubApi.createBookmark(bookmark)).resolves.toEqual({ accepted: true, location: null });
});

it('preserves Micropub errors for the form', async () => {
  const data = { error: 'invalid_request', error_description: 'Invalid bookmark URL' };
  fetch.mockResolvedValueOnce(Response.json(data, { status: 400 }));
  await expect(micropubApi.createBookmark(bookmark)).rejects.toMatchObject({ status: 400, data });
});
