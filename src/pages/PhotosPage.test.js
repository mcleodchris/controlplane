// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { apiClient } from '../lib/api/client.js';
import { PhotosPage } from './PhotosPage.js';

const find = selector => document.querySelector(selector);

afterEach(() => {
  PhotosPage.destroy();
  PhotosPage._activeTab = 'gallery';
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

it('appends gallery pages on demand and retries the same page after failure', async () => {
  const first = 'https://example.org/first.jpg';
  const second = 'https://example.org/second.jpg';
  const get = vi.spyOn(apiClient, 'get')
    .mockResolvedValueOnce({ images: [first], nextOffset: 48 })
    .mockRejectedValueOnce(new Error('Unavailable'))
    .mockResolvedValueOnce({ images: [second], nextOffset: null });
  PhotosPage.render(document.body);
  await vi.waitFor(() => expect(find('.photo-card img')?.src).toBe(first));
  expect(get).toHaveBeenCalledTimes(1);
  const more = find('.image-pager button');
  more.click();
  expect(more.disabled).toBe(true);
  await vi.waitFor(() => expect(more.textContent).toBe('Retry'));
  expect(find('.photo-card img').src).toBe(first);
  more.click();
  await vi.waitFor(() => expect(find('.photo-grid').childElementCount).toBe(2));
  expect(get.mock.calls.slice(1).map(([url]) => url)).toEqual(Array(2).fill('/images/list?limit=48&offset=48'));
  expect(more.parentElement.hidden).toBe(true);
  find('.photo-card:last-child').click();
  expect(find('#photo-detail-modal img').src).toBe(second);
});

it('ignores a late response after switching from Gallery to Upload', async () => {
  const pending = Promise.withResolvers();
  const get = vi.spyOn(apiClient, 'get').mockReturnValueOnce(pending.promise);
  PhotosPage.render(document.body);
  find('[data-tab=upload]').click();
  expect(get.mock.calls[0][1].signal.aborted).toBe(true);
  pending.resolve({ images: ['https://example.org/old.jpg'], nextOffset: null });
  await pending.promise;
  expect(find('#upload-drop-zone')).not.toBeNull();
  expect(find('.photo-grid')).toBeNull();
});

it('keeps the empty gallery prompt when there are no uploads', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ images: [], nextOffset: null });
  PhotosPage.render(document.body);
  await vi.waitFor(() => expect(find('.empty-state-title')?.textContent).toBe('No photos yet'));
  expect(find('.image-pager button').parentElement.hidden).toBe(true);
});
