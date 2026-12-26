// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { micropubApi } from '../lib/api/micropub.js';
import { BookmarksPage } from './BookmarksPage.js';

let form;
const target = 'https://example.org/read?a=1&b=2#section';
const location = 'https://chrismcleod.dev/bookmarks/reading-and-writing/';
const find = selector => form.querySelector(selector);
function fill(name, value) {
  const input = form.elements[name];
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
function pasteUrl(value) {
  form.elements.url.value = value;
  form.elements.url.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
}

beforeEach(() => {
  vi.spyOn(micropubApi, 'fetchBookmarkTitle').mockResolvedValue('Page title');
  vi.spyOn(micropubApi, 'createBookmark').mockResolvedValue({ accepted: true, location });
  BookmarksPage.render(document.body);
  form = document.querySelector('form');
  fill('url', target);
  fill('title', ' Reading & Writing ');
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('fills an editable title after pasting a URL and only publishes the reviewed title', async () => {
  form.reset();
  pasteUrl(target);
  expect(micropubApi.fetchBookmarkTitle).toHaveBeenCalledExactlyOnceWith(target);
  expect(find('#bookmark-title-hint').textContent).toContain('Fetching');
  await vi.waitFor(() => expect(form.elements.title.value).toBe('Page title'));
  expect(find('#bookmark-path').textContent).toBe('chrismcleod.dev/bookmarks/page-title/');
  expect(micropubApi.createBookmark).not.toHaveBeenCalled();
  fill('title', 'My title');
  expect(find('#bookmark-path').textContent).toBe('chrismcleod.dev/bookmarks/my-title/');
  pasteUrl(target);
  expect(micropubApi.fetchBookmarkTitle).toHaveBeenCalledTimes(1);
  form.requestSubmit();
  await vi.waitFor(() => expect(find('[role=status] a')?.href).toBe(location));
  expect(micropubApi.createBookmark).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ url: target, name: 'My title' }),
  );
});

it('skips invalid pastes, ordinary typing and lookups over an existing manual title', () => {
  pasteUrl('https://example.org/new');
  expect(form.elements.title.value).toBe(' Reading & Writing ');
  form.reset();
  pasteUrl('javascript:alert(1)');
  pasteUrl('https://user:secret@example.org');
  fill('url', target);
  expect(micropubApi.fetchBookmarkTitle).not.toHaveBeenCalled();
});

it('uses the latest pasted URL and clears an automatic title if its URL changes', async () => {
  form.reset();
  const first = Promise.withResolvers();
  micropubApi.fetchBookmarkTitle.mockReturnValueOnce(first.promise);
  pasteUrl(target);
  pasteUrl('https://example.org/new');
  await vi.waitFor(() => expect(form.elements.title.value).toBe('Page title'));
  first.resolve('Stale title');
  await new Promise(done => setTimeout(done, 0));
  expect(form.elements.title.value).toBe('Page title');
  fill('url', 'https://example.org/edited');
  expect(form.elements.title.value).toBe('');
  expect(find('#bookmark-path').textContent).toBe('');
});

it.each(['edit', 'clear', 'reset'])('ignores a pending title after a manual %s', async action => {
  form.reset();
  const lookup = Promise.withResolvers();
  micropubApi.fetchBookmarkTitle.mockReturnValueOnce(lookup.promise);
  pasteUrl(target);
  if (action !== 'reset') fill('title', 'My own title');
  if (action === 'clear') fill('title', '');
  if (action === 'reset') form.reset();
  lookup.resolve('Stale title');
  await new Promise(done => setTimeout(done, 0));
  expect(form.elements.title.value).toBe(action === 'edit' ? 'My own title' : '');
  expect(find('#bookmark-title-hint').textContent).toBe('');
});

it.each(['error', 'empty title'])('keeps manual publishing available after a lookup %s', async problem => {
  form.reset();
  if (problem === 'error') micropubApi.fetchBookmarkTitle.mockRejectedValueOnce(new Error('Offline'));
  else micropubApi.fetchBookmarkTitle.mockResolvedValueOnce('');
  pasteUrl(target);
  await vi.waitFor(() => expect(find('#bookmark-title-hint').textContent).toContain('Enter a title'));
  fill('title', 'Manual title');
  expect(find('#bookmark-title-hint').textContent).toBe('');
  form.requestSubmit();
  await vi.waitFor(() => expect(find('[role=status] a')?.href).toBe(location));
});

it('previews the site URL and publishes a bookmark with optional fields only once', async () => {
  expect(find('#bookmark-path').textContent).toBe('chrismcleod.dev/bookmarks/reading-and-writing/');
  fill('tags', ' reading, , Long Form, ');
  fill('date', '2026-06-10T15:30');
  fill('comment', 'A **good** read.');
  const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  form.elements.title.dispatchEvent(key);
  expect(key.defaultPrevented).toBe(true);
  expect(micropubApi.createBookmark).not.toHaveBeenCalled();

  form.requestSubmit();
  expect(find('fieldset').disabled).toBe(true);
  form.requestSubmit();
  await vi.waitFor(() => expect(find('[role=status] a')?.href).toBe(location));
  expect(micropubApi.createBookmark).toHaveBeenCalledExactlyOnceWith({
    url: target, name: 'Reading & Writing', tags: ['reading', 'Long Form'],
    content: 'A **good** read.', published: new Date('2026-06-10T15:30').toISOString(),
  });
  expect(find('fieldset').disabled).toBe(false);
  for (const input of form.querySelectorAll('input,textarea')) expect(input.value).toBe('');
  expect(find('#bookmark-path').textContent).toBe('');
});

it('preserves indentation and trailing whitespace in Markdown comments', async () => {
  const content = '    # example\n    print("hello")  \n';
  fill('comment', content);
  form.requestSubmit();
  await vi.waitFor(() => expect(find('[role=status] a')?.href).toBe(location));
  expect(micropubApi.createBookmark).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ content }),
  );
});

it('treats a whitespace-only comment as empty', async () => {
  fill('comment', '  \n\t  ');
  form.requestSubmit();
  await vi.waitFor(() => expect(find('[role=status] a')?.href).toBe(location));
  expect(micropubApi.createBookmark.mock.calls[0][0].content).toBeFalsy();
});

it.each([
  ['url', 'javascript:alert(1)'],
  ['url', 'https://user:secret@example.org'],
  ['title', '   '],
  ['title', '///'],
  ['title', '0'],
])('rejects invalid %s before submitting', (name, value) => {
  fill(name, value);
  form.dispatchEvent(new Event('submit', { cancelable: true }));
  expect(find('[role=alert]').textContent).toBeTruthy();
  expect(micropubApi.createBookmark).not.toHaveBeenCalled();
});

it('keeps edits after a conflict, lets the user retry and only links to web URLs', async () => {
  micropubApi.createBookmark.mockRejectedValueOnce({
    message: 'invalid_request', data: { error_description: 'Choose a different title.' },
  });
  form.requestSubmit();
  await vi.waitFor(() => expect(find('[role=alert]').textContent).toBe('Choose a different title.'));
  expect(form.elements.url.value).toBe(target);
  expect(form.elements.title.value).toBe(' Reading & Writing ');
  expect(find('fieldset').disabled).toBe(false);

  fill('title', 'Another title');
  expect(find('[role=alert]').textContent).toBe('');
  micropubApi.createBookmark.mockResolvedValueOnce({ accepted: true, location: 'javascript:alert(1)' });
  form.requestSubmit();
  await vi.waitFor(() => expect(find('[role=status]').textContent).toContain('Bookmark saved'));
  expect(find('[role=status] a')).toBeNull();
});

it('clears the form without sending a request', () => {
  find('[type=reset]').click();
  expect(form.elements.url.value).toBe('');
  expect(find('#bookmark-path').textContent).toBe('');
  expect(micropubApi.createBookmark).not.toHaveBeenCalled();
});
