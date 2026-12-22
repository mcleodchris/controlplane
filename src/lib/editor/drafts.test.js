// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { listDrafts, newDraft, removeDraft, saveDraft } from './drafts.js';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

// Interleave a second writer after the first writer has read the revision
// but immediately before its storage mutation. A sequential save misses this race.
function beforeMutation(method, otherTab) {
  const mutate = localStorage[method].bind(localStorage);
  vi.spyOn(localStorage, method).mockImplementationOnce((...args) => {
    otherTab();
    return mutate(...args);
  });
}

it('preserves both versions when two tabs save from the same revision concurrently', () => {
  const base = saveDraft({ ...newDraft(), content: 'Original' });
  beforeMutation('setItem', () => saveDraft({ ...base, content: 'Second tab' }));
  saveDraft({ ...base, content: 'First tab' });
  const copies = listDrafts();
  expect(copies.map(item => item.content).sort()).toEqual(['First tab', 'Second tab']);
  expect(copies[0].id).not.toBe(copies[1].id);
  expect(removeDraft(base)).toBe(false);
  expect(removeDraft(copies[0])).toBe(true);
  expect(listDrafts().map(item => item.content)).toEqual([copies[1].content]);
});

it('gives simultaneous branches distinct post IDs even if both tabs keep working without reloading', () => {
  const base = saveDraft(newDraft());
  let second;
  beforeMutation('setItem', () => { second = saveDraft({ ...base, title: 'Second' }); });
  const first = saveDraft({ ...base, title: 'First' });
  const revised = saveDraft({ ...first, content: 'First edit' });
  const other = saveDraft({ ...second, content: 'Second edit' });
  expect(revised.id).not.toBe(other.id);
  expect(listDrafts()).toEqual(expect.arrayContaining([revised, other]));
  expect(removeDraft(revised)).toBe(true);
  expect(listDrafts()).toEqual([other]);
});

it('cannot delete an edit made between the revision check and removal', () => {
  const base = saveDraft({ ...newDraft(), content: 'Original' });
  beforeMutation('removeItem', () => saveDraft({ ...base, content: 'Keep me' }));
  removeDraft(base);
  expect(listDrafts().map(item => item.content)).toEqual(['Keep me']);
});

it('keeps the previous version if saving fails and upgrades an existing id-keyed draft on retry', () => {
  const base = { ...newDraft(), revision: 'old', updated: 100, title: 'Saved earlier' };
  localStorage.setItem('controlplane:post:' + base.id, JSON.stringify(base));
  expect(listDrafts()).toEqual([base]);
  vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => { throw new Error('Full'); });
  expect(() => saveDraft({ ...base, content: 'New' })).toThrow('Full');
  expect(listDrafts()).toEqual([base]);
  const saved = saveDraft({ ...base, content: 'New' });
  expect(saved.id).toBe(base.id);
  expect(listDrafts()).toEqual([saved]);
  expect(removeDraft(base)).toBe(false);
  expect(removeDraft(saved)).toBe(true);
  expect(listDrafts()).toEqual([]);
});
