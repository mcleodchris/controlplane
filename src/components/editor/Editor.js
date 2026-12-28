import '../../assets/styles/editor.css';
import { html } from '../../lib/html/html.js';
import { listDrafts, newDraft, saveDraft } from '../../lib/editor/drafts.js';
import { postFields, downloadDraft } from '../../lib/editor/post.js';
import { createMarkdownEditor } from '../../lib/editor/markdown.js';
import { icon, paint, shortcuts, workspace } from './controls.js';
import { insertImage, insertLink } from './insert.js';
import { draftLibrary } from './library.js';
import { postDetails } from './details.js';
import { Toast } from '../common/Toast.js';

const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' });

// A 401 or browser Back can tear down the route even if storage is full.
// Keep that last unsaved edit in this tab until the editor can retry.
let recovery;

export function openEditor(container, signal) {
  paint(container, workspace);
  const root = container.querySelector('.writer');
  const get = selector => root.querySelector(selector);
  const source = get('.writer-source');
  const preview = get('.writer-preview');
  const title = get('.writer-title');
  const tags = get('.writer-tags');
  const status = get('[data-action=save]');
  const warning = get('.writer-warning');
  let editor;
  let draft;
  let dirty = false;
  let saveTimer;
  let previewTimer;
  let previousMode;
  let pendingDetails;

  function fitTitle() {
    if (!title.clientWidth) return;
    title.style.height = 'auto';
    title.style.height = `${title.scrollHeight}px`;
  }

  function setFields() {
    title.value = draft.title;
    tags.value = draft.tags;
    get('.writer-date').textContent = day.format(draft.date ? new Date(draft.date) : new Date());
    fitTitle();
  }

  function save() {
    clearTimeout(saveTimer);
    if (!dirty) return true;
    try {
      const saved = saveDraft(draft);
      if (saved.id !== draft.id) Toast.info('The draft changed in another tab. Saved your edits as a new draft.');
      draft = saved;
      dirty = false;
      warning.hidden = true;
      paint(status, html`${icon('circle-check')} Saved locally`);
      return true;
    } catch {
      status.textContent = 'Retry save';
      warning.hidden = false;
      return false;
    }
  }

  function syncScroll() {
    const range = source.scrollHeight - source.clientHeight;
    if (range > 0) preview.scrollTop = source.scrollTop / range * (preview.scrollHeight - preview.clientHeight);
  }

  async function showPreview() {
    clearTimeout(previewTimer);
    if (root.dataset.mode === 'write') return;
    try {
      const { renderPreview } = await import('../../lib/editor/preview.js');
      if (signal.aborted || root.dataset.mode === 'write') return;
      renderPreview(preview, postFields(draft));
      if (root.dataset.mode === 'split') syncScroll();
    } catch (error) {
      console.error(error);
      preview.textContent = 'Couldn’t render this preview. Your Markdown is still available in Write.';
    }
  }

  function mode(name) {
    root.dataset.mode = name;
    for (const button of root.querySelectorAll('button[data-mode]')) {
      button.setAttribute('aria-pressed', String(name === button.dataset.mode));
    }
    fitTitle();
    editor.view.requestMeasure();
    showPreview();
  }

  function toggleFocus() {
    if (root.classList.toggle('writer-focus')) {
      previousMode = root.dataset.mode;
      mode('write');
      editor.focus();
    } else {
      mode(previousMode);
    }
  }

  function stats() {
    const words = draft.content.match(/\S+/g)?.length || 0;
    get('.writer-count').textContent = `${words.toLocaleString()} ${words === 1 ? 'word' : 'words'}`;
    get('.writer-time').textContent = `${Math.ceil(words / 220)} min read`;
  }

  function change(fields) {
    draft = { ...draft, ...fields };
    if (!dirty) status.textContent = 'Saving…';
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(save, 400);
    if ('content' in fields) stats();
    if (root.dataset.mode === 'split') {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(showPreview, 180);
    }
  }

  function load(item) {
    editor?.destroy();
    draft = item;
    dirty = false;
    warning.hidden = true;
    paint(status, draft.updated ? html`${icon('circle-check')} Saved locally` : html`${icon('hard-drive')} Save draft`);
    setFields();
    stats();
    editor = createMarkdownEditor(get('.writer-body'), {
      content: draft.content,
      onChange: content => change({ content }),
      onLink: () => insertLink(root, editor),
      onImage: () => insertImage(root, editor, signal),
    });
    source.scrollTop = preview.scrollTop = 0;
    mode(root.dataset.mode === 'preview' ? 'write' : root.dataset.mode);
    if (!draft.title && !draft.content && window.matchMedia('(pointer: fine)').matches) title.focus();
  }

  function details(publishing) {
    save();
    pendingDetails = postDetails(root, {
      draft,
      publishing,
      update(fields) {
        change(fields);
        setFields();
        save();
        showPreview();
        return draft;
      },
      onPublished: () => load(newDraft()),
    });
  }

  function manualSave() {
    if (!draft.updated) dirty = true;
    if (save()) Toast.success('Draft saved in this browser.');
  }

  const actions = {
    drafts: () => draftLibrary(root, { current: () => draft, save, open: load }),
    new: () => { if (save()) load(newDraft()); },
    save: manualSave,
    download: () => downloadDraft(draft),
    shortcuts: () => shortcuts(root),
    settings: () => details(false),
    publish: () => details(true),
    focus: toggleFocus,
    exit: toggleFocus,
  };

  root.addEventListener('click', event => {
    if (event.target.closest('dialog')) return;
    const button = event.target.closest('button');
    if (button?.dataset.mode) return mode(button.dataset.mode);
    if (button?.dataset.action) {
      const action = button.dataset.action;
      if (actions[action]) actions[action]();
      else editor.command(action);
    }
    if (event.target.closest('[data-link]') && !save()) {
      event.preventDefault();
      event.stopPropagation();
    }
  });
  title.addEventListener('input', () => {
    title.value = title.value.replace(/[\r\n]+/g, ' ');
    fitTitle();
    change({ title: title.value });
  });
  title.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    editor.focus();
  });
  tags.addEventListener('input', () => change({ tags: tags.value }));
  source.addEventListener('scroll', () => {
    if (root.dataset.mode === 'split') syncScroll();
  });
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || get('dialog[open]')) return;
    if (event.key === 'Escape' && root.classList.contains('writer-focus')) {
      toggleFocus();
      return;
    }
    if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 's' && !event.shiftKey) manualSave();
    else if (key === 'f' && event.shiftKey) toggleFocus();
    else if (key === 'k' && !event.shiftKey && root.dataset.mode !== 'preview') editor.command('link');
    else return;
    event.preventDefault();
  }, { signal });

  const resize = new ResizeObserver(fitTitle);
  resize.observe(get('.writer-paper'));
  document.fonts?.ready.then(() => { if (!signal.aborted) fitTitle(); });
  window.addEventListener('pagehide', save, { signal });
  window.addEventListener('beforeunload', event => {
    if (!save()) {
      event.preventDefault();
      event.returnValue = true;
    }
  }, { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); }, { signal });
  signal.addEventListener('abort', () => {
    const fields = pendingDetails?.();
    if (fields) {
      draft = { ...draft, ...fields };
      dirty = true;
    }
    if (!save()) recovery = draft;
    clearTimeout(previewTimer);
    resize.disconnect();
    editor?.destroy();
    root.remove();
  }, { once: true });
  if (recovery) {
    load(recovery);
    recovery = undefined;
    dirty = true;
    save();
    return;
  }
  let recent;
  try {
    recent = listDrafts()[0];
  } catch {
    Toast.warning('Can’t read local drafts. Check your browser storage settings.');
  }
  load(recent || newDraft());
}
