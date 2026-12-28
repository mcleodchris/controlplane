// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EditorView } from '@codemirror/view';
import { apiClient } from '../../lib/api/client.js';
import { listDrafts, newDraft, saveDraft } from '../../lib/editor/drafts.js';
import { openEditor } from './Editor.js';

let controller;
const find = selector => document.querySelector(selector);
const view = () => EditorView.findFromDOM(find('.cm-content'));
const click = action => find(`[data-action="${action}"]`).click();
function fill(selector, value) {
  const field = find(selector);
  field.value = value;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}
function insert(text) {
  const editor = view();
  editor.dispatch(editor.state.replaceSelection(text));
}
const submit = () => find('dialog[open] form').requestSubmit();

// Match the browser's asynchronous selectionchange behaviour during CM transactions.
const ignoreSelectionChange = event => event.stopImmediatePropagation();
beforeEach(() => {
  document.addEventListener('selectionchange', ignoreSelectionChange);
  vi.spyOn(apiClient, 'post').mockRejectedValue(new Error('Unexpected POST'));
  vi.spyOn(apiClient, 'get').mockRejectedValue(new Error('Unexpected GET'));
  controller = new AbortController();
  openEditor(document.body, controller.signal);
});
afterEach(() => {
  controller.abort();
  document.removeEventListener('selectionchange', ignoreSelectionChange);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  localStorage.clear();
  vi.restoreAllMocks();
});

it('saves locally after typing and on navigation, and restores independent drafts without publishing', async () => {
  expect(listDrafts()).toEqual([]);
  fill('.writer-title', 'First');
  insert('A long post');
  await vi.waitFor(() => expect(listDrafts()[0]?.content).toBe('A long post'));
  click('new');
  fill('.writer-title', 'Second');
  insert('Another');
  click('drafts');
  expect(listDrafts()).toHaveLength(2);
  fill('.writer-library input', 'First');
  click('open');
  expect(view().state.sliceDoc()).toBe('A long post');
  insert('…');
  controller.abort();
  expect(find('.writer')).toBeNull();
  expect(listDrafts().find(draft => draft.title === 'First').content).toContain('…');
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(apiClient.get).not.toHaveBeenCalled();
});

it('restores the split view on Escape and renders metadata and Markdown locally', async () => {
  fill('.writer-title', 'Write');
  fill('.writer-tags', 'How To, A/B');
  insert('**Bold**');
  find('button[data-mode=split]').click();
  await vi.waitFor(() => expect(find('.post-preview strong')?.textContent).toBe('Bold'));
  expect(find('.post-topics').textContent).toContain('#a-b');
  click('focus');
  expect(find('.writer-focus').dataset.mode).toBe('write');
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  expect(find('.writer-focus')).toBeNull();
  expect(find('.writer').dataset.mode).toBe('split');
  expect(apiClient.post).not.toHaveBeenCalled();
});

it('searches by title locally, keeps selected text and inserts the actual archive URL', async () => {
  apiClient.get.mockResolvedValue({ posts: [
    { title: 'Other post', url: 'https://chrismcleod.dev/blog/another/' },
    { title: 'HTTP/2 in Caddy', url: 'https://chrismcleod.dev/blog/custom/' },
  ] });
  insert('Read this now');
  view().dispatch({ selection: { anchor: 5, head: 10 } });
  click('link');
  fill('[name=query]', 'caddy http');
  await vi.waitFor(() => expect(find('[role=option] strong')?.textContent).toBe('HTTP/2 in Caddy'));
  expect(apiClient.get).toHaveBeenCalledWith('/posts');
  submit();
  expect(view().state.sliceDoc()).toBe('Read [this](https://chrismcleod.dev/blog/custom/) now');
});

it('accepts an external link when the archive is unavailable, and escapes Markdown delimiters', async () => {
  click('link');
  await vi.waitFor(() => expect(find('dialog p').textContent).toContain('Couldn’t load'));
  fill('[name=query]', 'javascript:alert(1)');
  expect(find('form .writer-primary').disabled).toBe(true);
  fill('[name=query]', 'https://example.org/a(b)');
  fill('[name=label]', 'A [link]');
  submit();
  expect(view().state.sliceDoc()).toBe('[A \\[link\\]](https://example.org/a%28b%29)');
});

it('uses the Mage thumbnail for selection and the original with alt text and caption for the post', async () => {
  apiClient.get.mockResolvedValue([
    { original: 'https://example.org/full.png', metadata: { avif: [{ url: 'https://example.org/tiny.avif' }] } },
  ]);
  insert('By the shore.');
  click('image');
  await vi.waitFor(() => expect(find('.writer-gallery img')?.src).toBe('https://example.org/tiny.avif'));
  expect(apiClient.get).toHaveBeenCalledWith('/images/list?limit=48&offset=0', { signal: expect.any(AbortSignal) });
  fill('[name=filter]', 'unknown');
  expect(find('.writer-gallery img')).toBeNull();
  fill('[name=filter]', 'FULL');
  expect(find('.writer-gallery img').src).toBe('https://example.org/tiny.avif');
  expect(apiClient.get).toHaveBeenCalledTimes(1);
  find('.writer-gallery button').click();
  fill('[name=alt]', 'The sea');
  fill('[name=caption]', 'Winter');
  submit();
  expect(view().state.sliceDoc()).toBe('By the shore.\n\n![The sea](https://example.org/full.png "Winter")');
});

it('searches all uploads, ignores stale results and keeps the selection when loading more', async () => {
  const first = Promise.withResolvers();
  apiClient.get.mockReturnValueOnce(first.promise)
    .mockResolvedValueOnce({ images: ['https://example.org/shore.jpg'], nextOffset: 48 })
    .mockResolvedValueOnce({ images: ['https://example.org/coast.jpg'], nextOffset: null });

  click('image');
  expect(find('[name=filter]').maxLength).toBe(200);
  fill('[name=filter]', 'Sea');
  fill('[name=filter]', 'Sea & sky');
  expect(apiClient.get.mock.calls[0][1].signal.aborted).toBe(true);
  await vi.waitFor(() => expect(find('.writer-gallery img')?.src).toBe('https://example.org/shore.jpg'));
  expect(apiClient.get.mock.calls[1][0]).toBe('/images/list?limit=48&offset=0&q=Sea+%26+sky');
  first.resolve({ images: ['https://example.org/stale.jpg'], nextOffset: null });
  await first.promise;
  const card = find('.writer-gallery button');
  card.click();
  fill('[name=alt]', 'Sea and sky');
  find('.image-pager button').click();
  await vi.waitFor(() => expect(find('.writer-gallery button:last-child img').src).toBe('https://example.org/coast.jpg'));
  expect(apiClient.get.mock.calls[2][0]).toBe('/images/list?limit=48&offset=48&q=Sea+%26+sky');
  expect(find('.writer-gallery').childElementCount).toBe(2);
  expect(find('.writer-gallery [aria-pressed=true]')).toBe(card);
  submit();
  expect(view().state.sliceDoc()).toBe('![Sea and sky](https://example.org/shore.jpg)');
});

it('cancels the picker request on navigation', () => {
  apiClient.get.mockReturnValueOnce(new Promise(() => {}));
  click('image');
  controller.abort();
  expect(apiClient.get.mock.calls[0][1].signal.aborted).toBe(true);
});

it('only publishes on confirmation, preserves a failed draft and removes only the confirmed one', async () => {
  const other = saveDraft({ ...newDraft(), title: 'Keep this draft' });
  insert('**Body**\n');
  fill('.writer-title', 'On/Off');
  click('settings');
  fill('[name=tags]', 'Web Dev, C#, web dev');
  fill('textarea[name=description]', 'A summary');
  fill('input[name=date]', '2026-02-28T13:05');
  submit();
  const current = listDrafts().find(draft => draft.id !== other.id);
  expect(current.description).toBe('A summary');
  click('publish');
  expect(find('dialog[open] .writer-path').textContent).toBe('chrismcleod.dev/blog/on-off/');
  expect(apiClient.post).not.toHaveBeenCalled();
  apiClient.post.mockRejectedValueOnce(new Error('Title taken'));
  submit();
  await vi.waitFor(() => expect(find('dialog[open] [role=alert]').textContent).toBe('Title taken'));
  expect(apiClient.post).toHaveBeenCalledWith('/publish', {
    type: 'blog',
    data: {
      frontmatter: {
        id: current.id, title: 'On/Off', tags: ['web-dev', 'c'], description: 'A summary',
        date: new Date('2026-02-28T13:05').toISOString(),
      },
      content: '**Body**\n',
    },
  });
  expect(listDrafts().find(item => item.id === current.id).content).toBe('**Body**\n');
  apiClient.post.mockResolvedValueOnce({ url: 'https://chrismcleod.dev/blog/on-off/' });
  submit();
  await vi.waitFor(() => expect(listDrafts()).toEqual([other]));
  expect(view().state.sliceDoc()).toBe('');
  expect(apiClient.post).toHaveBeenCalledTimes(2);
});

it('does not discard unsaved text if the storage quota is reached', () => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() { throw new Error('Full'); } });
  insert('Keep this');
  click('new');
  expect(find('.writer-warning').hidden).toBe(false);
  expect(view().state.sliceDoc()).toBe('Keep this');
  controller.abort();
  vi.unstubAllGlobals();
  controller = new AbortController();
  openEditor(document.body, controller.signal);
  expect(view().state.sliceDoc()).toBe('Keep this');
  click('new');
  expect(listDrafts()[0].content).toBe('Keep this');
});

it('keeps a separate copy when the active draft has been changed in another tab', () => {
  insert('Original');
  window.dispatchEvent(new Event('pagehide'));
  const first = listDrafts()[0];
  saveDraft({ ...first, content: 'Other tab' });
  insert('!');
  window.dispatchEvent(new Event('pagehide'));
  expect(listDrafts().map(item => item.content).sort()).toEqual(['Original!', 'Other tab']);
});

it('requires confirmation for deletion and never autosaves the deleted draft again', () => {
  insert('Delete me');
  click('drafts');
  click('delete');
  find('dialog[open] .btn-ghost').click();
  expect(listDrafts()[0].content).toBe('Delete me');
  click('delete');
  find('dialog[open] .btn-danger').click();
  window.dispatchEvent(new Event('pagehide'));
  expect(view().state.sliceDoc()).toBe('');
  expect(listDrafts()).toEqual([]);
  expect(apiClient.post).not.toHaveBeenCalled();
});

it('does not commit on Return in metadata or clear a draft on an unconfirmed API response', async () => {
  insert('Still editing');
  fill('.writer-title', 'Pending');
  click('publish');
  const event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
  find('dialog [name=title]').dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
  expect(apiClient.post).not.toHaveBeenCalled();
  apiClient.post.mockResolvedValueOnce(null);
  submit();
  await vi.waitFor(() => expect(find('dialog [role=alert]').textContent).toContain('Check your repository'));
  expect(listDrafts()[0].content).toBe('Still editing');
  expect(view().state.sliceDoc()).toBe('Still editing');
});

it('allows a newer edit in a second tab to survive a pending publish', async () => {
  fill('.writer-title', 'Thoughts');
  insert('First version');
  click('publish');
  let finish;
  apiClient.post.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  submit();
  expect(find('dialog [type=submit]').disabled).toBe(true);
  saveDraft({ ...listDrafts()[0], content: 'Revised in another tab' });
  finish({ url: 'https://chrismcleod.dev/blog/thoughts/' });
  await vi.waitFor(() => expect(find('dialog[open] a.writer-path')).not.toBeNull());
  expect(listDrafts()[0].content).toBe('Revised in another tab');
});

it('generates editable alt text only for a selected upload, using the original URL', async () => {
  const original = 'https://example.org/shore.jpg';
  apiClient.get.mockResolvedValue([{ original, metadata: { webp: [{ url: 'https://example.org/tiny.webp' }] } }]);
  apiClient.post.mockResolvedValue({ altText: ' A [red] boat\nin the bay. ' });
  click('image');
  await vi.waitFor(() => expect(find('.writer-gallery img')).not.toBeNull());
  const generate = find('.writer-generate');
  expect(generate.disabled).toBe(true);
  find('.writer-gallery button').click();
  expect(apiClient.post).not.toHaveBeenCalled();
  expect(generate.disabled).toBe(false);
  generate.click();
  expect(generate.disabled).toBe(true);
  expect(find('.writer-images .writer-primary').disabled).toBe(true);
  await vi.waitFor(() => expect(find('[name=alt]').value).toBe('A [red] boat in the bay.'));
  expect(apiClient.post).toHaveBeenCalledExactlyOnceWith('/openai/generate-alt-text', { imageUrl: original });
  fill('[name=alt]', 'A [red] boat in the harbour.');
  submit();
  expect(view().state.sliceDoc()).toBe('![A \\[red\\] boat in the harbour.](https://example.org/shore.jpg)');
});

it('discards a delayed alt text result if the image changes', async () => {
  apiClient.get.mockResolvedValue(['https://example.org/boat.jpg', 'https://example.org/cloud.jpg']);
  let resolve;
  apiClient.post.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  click('image');
  await vi.waitFor(() => expect(find('.writer-gallery button')).not.toBeNull());
  find('.writer-gallery button').click();
  find('.writer-generate').click();
  find('.writer-gallery button:last-child').click();
  resolve({ altText: 'A boat' });
  await new Promise(done => setTimeout(done, 0));
  expect(find('[name=alt]').value).toBe('');
  expect(find('.writer-generate').disabled).toBe(false);
  submit();
  expect(view().state.sliceDoc()).toBe('![](https://example.org/cloud.jpg)');
});

it('generates from the current title and Markdown, supports undo, and saves the reviewed description locally', async () => {
  apiClient.post.mockResolvedValue({ description: 'The generated summary.' });
  insert('**One** winter night.');
  click('settings');
  fill('input[name=title]', 'Current title');
  fill('[name=tags]', 'winter');
  fill('textarea[name=description]', 'My summary');
  const generate = find('.writer-generate');
  const field = find('textarea[name=description]');
  expect(apiClient.post).not.toHaveBeenCalled();
  generate.click();
  await vi.waitFor(() => expect(field.value).toBe('The generated summary.'));
  expect(apiClient.post).toHaveBeenCalledExactlyOnceWith('/openai/generate-post-description', {
    title: 'Current title', content: '**One** winter night.',
  });
  expect(listDrafts()[0].description).toBe('');
  find('.writer-undo').click();
  expect(field.value).toBe('My summary');
  generate.click();
  await vi.waitFor(() => expect(field.value).toBe('The generated summary.'));
  fill('textarea[name=description]', 'The reviewed summary.');
  submit();
  expect(listDrafts()[0].description).toBe('The reviewed summary.');
  expect(apiClient.post).toHaveBeenCalledTimes(2);
});

it('keeps manual descriptions on failure, empty results, and edits while waiting in the publish dialog', async () => {
  insert('Post text');
  click('publish');
  const generate = find('.writer-generate');
  const description = 'A work in progress';
  fill('textarea[name=description]', description);
  apiClient.post.mockRejectedValueOnce(new Error('Service offline')).mockResolvedValueOnce({ description: ' ' });
  for (let i = 0; i < 2; i++) {
    generate.click();
    await vi.waitFor(() => expect(find('.writer-ai .form-error')).not.toBeNull());
    expect(find('textarea[name=description]').value).toBe(description);
    expect(generate.disabled).toBe(false);
  }
  let finish;
  apiClient.post.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  generate.click();
  submit();
  expect(find('[type=submit]').disabled).toBe(true);
  fill('textarea[name=description]', 'Newer edit');
  finish({ description: 'Delayed result' });
  await new Promise(done => setTimeout(done, 0));
  expect(find('textarea[name=description]').value).toBe('Newer edit');
  expect(find('[type=submit]').disabled).toBe(false);
  expect(apiClient.post).toHaveBeenCalledTimes(3);
  expect(apiClient.post.mock.calls.every(([path]) => path === '/openai/generate-post-description')).toBe(true);
});

it('keeps manual post details available when there is no content to summarise', () => {
  click('settings');
  const generate = find('.writer-generate');
  expect(generate.disabled).toBe(true);
  generate.click();
  expect(apiClient.post).not.toHaveBeenCalled();
  fill('textarea[name=description]', 'Starting with the summary');
  submit();
  expect(listDrafts()[0].description).toBe('Starting with the summary');
});

it.each(['settings', 'publish'])('recovers %s edits if description generation signs the writer out', async action => {
  fill('.writer-title', 'Before');
  insert('Keep the body too');
  click(action);
  fill('input[name=title]', 'In progress');
  fill('input[name=tags]', 'writing, draft');
  fill('textarea[name=description]', 'My own summary');
  fill('input[name=date]', '2026-12-22T13:05');
  // Authentication replaces the layout before the router destroys the old page.
  apiClient.post.mockImplementationOnce(async () => {
    document.body.replaceChildren();
    controller.abort();
    throw new Error('Unauthorized');
  });
  find('.writer-generate').click();
  await vi.waitFor(() => expect(controller.signal.aborted).toBe(true));
  controller = new AbortController();
  openEditor(document.body, controller.signal);
  expect(view().state.sliceDoc()).toBe('Keep the body too');
  expect(find('.writer-title').value).toBe('In progress');
  expect(find('.writer-tags').value).toBe('writing, draft');
  click('settings');
  expect(find('textarea[name=description]').value).toBe('My own summary');
  expect(find('input[name=date]').value).toBe('2026-12-22T13:05');
  expect(listDrafts()).toHaveLength(1);
  expect(apiClient.post).toHaveBeenCalledExactlyOnceWith('/openai/generate-post-description', {
    title: 'In progress', content: 'Keep the body too',
  });
});

it('discards explicitly cancelled form edits even if a pending request then signs the writer out', async () => {
  fill('.writer-title', 'Original title');
  insert('Body');
  click('settings');
  fill('input[name=title]', 'Discard this');
  fill('textarea[name=description]', 'Discard this too');
  let fail;
  apiClient.post.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
  find('.writer-generate').click();
  find('dialog .btn-ghost').click();
  controller.abort();
  fail(new Error('Unauthorized'));
  await Promise.resolve();
  expect(listDrafts()).toMatchObject([{ title: 'Original title', description: '', content: 'Body' }]);
});

it('allows cleanup at quota and saves the current edits before switching drafts', () => {
  const other = saveDraft({ ...newDraft(), title: 'Keep', content: 'Another post' });
  const old = saveDraft({ ...newDraft(), title: 'Delete' });
  insert('First version');
  click('save');
  const active = listDrafts().find(item => item.content === 'First version');
  const write = localStorage.setItem.bind(localStorage);
  vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
    if (listDrafts().some(item => item.id === old.id)) throw new DOMException('Full', 'QuotaExceededError');
    write(key, value);
  });
  insert(' plus edits');
  click('drafts');
  const dialog = find('.writer-library');
  expect(dialog?.open).toBe(true);
  expect(dialog.querySelector('[role=alert]').textContent).toContain('save');
  const fileAction = (item, action) => dialog.querySelector(`[data-id="${item.id}"] [data-action="${action}"]`).click();
  expect(dialog.querySelector('[aria-current=true] [data-action=delete]')).toBeNull();
  dialog.querySelector('[data-action=new]').click();
  fileAction(other, 'open');
  fileAction(active, 'open');
  expect(dialog.open).toBe(true);
  expect(view().state.sliceDoc()).toBe('First version plus edits');
  fileAction(old, 'delete');
  find('dialog .btn-danger').click();
  fileAction(other, 'open');
  expect(dialog.open).toBe(false);
  expect(view().state.sliceDoc()).toBe('Another post');
  expect(listDrafts().map(item => item.content).sort()).toEqual(['Another post', 'First version plus edits']);
  expect(find('.writer-warning').hidden).toBe(true);
});

it('keeps the in-memory text when retrying a save from the current library row', () => {
  insert('Saved');
  click('save');
  insert(' and edited');
  vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('Full'); });
  click('drafts');
  expect(find('.writer-warning').hidden).toBe(false);
  click('open');
  expect(find('.writer-library[open]')).toBeNull();
  expect(view().state.sliceDoc()).toBe('Saved and edited');
  expect(listDrafts()).toMatchObject([{ content: 'Saved and edited' }]);
});
