import { generateGuid } from '../utils/guid.js';

const PREFIX = 'controlplane:post:';

export function newDraft() {
  return { id: generateGuid(), title: '', tags: '', date: '', description: '', content: '' };
}

export function listDrafts() {
  const drafts = [];
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key?.startsWith(PREFIX)) continue;
    try {
      const draft = JSON.parse(localStorage.getItem(key));
      if (draft && key === PREFIX + draft.id && Number.isFinite(draft.updated)
          && ['title', 'content', 'tags', 'description', 'date'].every(k => typeof draft[k] === 'string')
          && (!draft.date || Number.isFinite(Date.parse(draft.date)))) {
        drafts.push(draft);
      }
    } catch (error) {
      // One damaged entry shouldn't prevent access to the rest of the library.
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  return drafts.sort((a, b) => b.updated - a.updated);
}

function changedElsewhere(draft) {
  const stored = localStorage.getItem(PREFIX + draft.id);
  return (stored && JSON.parse(stored).revision) !== (draft.revision ?? null);
}

// Separate records avoid rewriting other posts and make storage failures atomic.
export function saveDraft(draft) {
  const saved = {
    ...draft,
    id: changedElsewhere(draft) ? generateGuid() : draft.id,
    revision: generateGuid(),
    updated: Date.now(),
  };
  localStorage.setItem(PREFIX + saved.id, JSON.stringify(saved));
  return saved;
}

export function removeDraft(draft) {
  if (changedElsewhere(draft)) return false;
  localStorage.removeItem(PREFIX + draft.id);
  return true;
}
