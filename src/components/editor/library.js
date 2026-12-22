import { html } from '../../lib/html/html.js';
import { listDrafts, newDraft, removeDraft } from '../../lib/editor/drafts.js';
import { icon, openDialog, paint, toolButton } from './controls.js';

const stamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function draftLibrary(root, { current, save, open }) {
  const dialog = openDialog(root, 'Drafts', html`
    <p>Saved in this browser only.</p>
    <button class="writer-primary" data-action="new">${icon('square-pen')} New post</button>
    <input type="search" aria-label="Search drafts" class="form-input" placeholder="Search drafts" autofocus>
    <p class="form-error" role="alert"></p>
    <div class="writer-files"></div>
  `, 'writer-library');
  const search = dialog.querySelector('input');
  const files = dialog.querySelector('.writer-files');
  const error = dialog.querySelector('[role=alert]');
  let drafts;
  let activeRevision;
  let saved;

  function trySave() {
    saved = save();
    error.textContent = saved ? ''
      : 'Couldn’t save your edits. Delete another draft to free up space, or close Drafts and download a copy.';
    return saved;
  }

  const isCurrent = item => item.revision && item.revision === activeRevision;

  function switchTo(item) {
    // Saving can change the active revision. Never reload its older snapshot.
    const alreadyOpen = isCurrent(item);
    if (!trySave()) return;
    dialog.close();
    if (!alreadyOpen) open(item);
  }

  function refresh() {
    try {
      drafts = listDrafts();
      activeRevision = current().revision;
    } catch {
      error.textContent = 'Can’t access drafts in this browser.';
      return;
    }
    const term = search.value.toLowerCase().trim();
    const matches = drafts.filter(item => [item.title, item.content, item.tags]
      .some(field => field.toLowerCase().includes(term)));
    paint(files, html`
      ${!matches.length && html`<p>${drafts.length ? 'No matching drafts.' : 'Your drafts will appear here as you write.'}</p>`}
      ${matches.map(item => html`
        <div class="writer-file" data-id="${item.id}" aria-current="${String(isCurrent(item))}">
          <button data-action="open">
            <strong>${icon('file-text')}<span>${item.title || 'Untitled post'}</span></strong>
            <span>${item.content.trim().slice(0, 140) || 'Empty draft'}</span>
            <small>${stamp.format(item.updated)}</small>
          </button>
          ${(saved || !isCurrent(item)) && toolButton('delete', 'Delete draft', 'trash-2')}
        </div>`)}
    `);
  }
  search.addEventListener('input', refresh);
  dialog.querySelector('[data-action=new]').addEventListener('click', () => switchTo(newDraft()));
  files.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const draft = drafts.find(item => item.id === button.closest('[data-id]').dataset.id);
    if (button.dataset.action === 'open') return switchTo(draft);
    const confirm = openDialog(root, 'Delete draft?', html`
      <p>This permanently deletes “${draft.title || 'Untitled post'}” from this browser.</p>
      <footer>
        <button class="btn btn-ghost" data-action="close">Cancel</button>
        <button class="btn btn-danger">Delete draft</button>
      </footer>
    `);
    confirm.querySelector('.btn-danger').addEventListener('click', () => {
      confirm.close();
      try {
        if (!removeDraft(draft)) {
          error.textContent = 'This draft changed in another tab. Review the latest version before deleting.';
        } else if (isCurrent(draft)) {
          dialog.close();
          open(newDraft());
          return;
        } else {
          trySave();
        }
        refresh();
      } catch {
        error.textContent = 'Couldn’t delete the draft.';
      }
    });
  });
  trySave();
  refresh();
}
