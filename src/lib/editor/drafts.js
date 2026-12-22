import { generateGuid } from '../utils/guid.js';

const PREFIX = 'controlplane:post:';

const recordKey = draft => PREFIX + draft.revision + ':' + draft.id;

export function newDraft() {
  return { id: generateGuid(), title: '', tags: '', date: '', description: '', content: '' };
}

function draftKeys() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(PREFIX)) keys.push(key);
  }
  return keys;
}

export function listDrafts() {
  const drafts = [];
  for (const key of draftKeys()) {
    try {
      const draft = JSON.parse(localStorage.getItem(key));
      if (draft && typeof draft.id === 'string' && typeof draft.revision === 'string'
          && (key === recordKey(draft) || key === PREFIX + draft.id)
          && Number.isFinite(draft.updated)
          && ['title', 'content', 'tags', 'description', 'date'].every(k => typeof draft[k] === 'string')
          && (!draft.date || Number.isFinite(Date.parse(draft.date)))) {
        drafts.push(draft);
      }
    } catch (error) {
      // One damaged entry shouldn't prevent access to the rest of the library.
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  drafts.sort((a, b) => b.updated - a.updated || a.revision.localeCompare(b.revision));
  // Simultaneous saves can both inherit the same post ID. Give each fork
  // its own ID when opened. Storage identity is always the revision.
  const ids = new Set();
  for (const draft of drafts) {
    if (ids.has(draft.id)) draft.id = draft.revision;
    ids.add(draft.id);
  }
  return drafts;
}

function revisionKey(draft, keys) {
  if (!draft.revision) return;
  const key = keys.find(key => key.startsWith(PREFIX + draft.revision + ':'));
  if (key) return key;
  // Drafts written before revision keys are upgraded on their next save.
  const legacy = PREFIX + draft.id;
  if (JSON.parse(localStorage.getItem(legacy))?.revision === draft.revision) return legacy;
}

// Write a new immutable record before retiring only the exact revision we
// edited. This also works during pagehide and on HTTP without Web Locks.
export function saveDraft(draft) {
  const keys = draftKeys();
  const previous = revisionKey(draft, keys);
  // Both tabs may keep editing after an overlapping write. Check the keys
  // for another owner of this post ID without reading every draft body.
  const conflict = (draft.revision && !previous)
    || keys.some(key => key !== previous && key.endsWith(':' + draft.id));
  const saved = {
    ...draft,
    id: conflict ? generateGuid() : draft.id,
    revision: generateGuid(),
    updated: Date.now(),
  };
  localStorage.setItem(recordKey(saved), JSON.stringify(saved));
  if (previous) localStorage.removeItem(previous);
  return saved;
}

export function removeDraft(draft) {
  const key = revisionKey(draft, draftKeys());
  if (!key) return false;
  localStorage.removeItem(key);
  return true;
}
