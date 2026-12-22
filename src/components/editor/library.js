import { html } from '../../lib/html/html.js';
import { listDrafts, newDraft, removeDraft } from '../../lib/editor/drafts.js';
import { icon, openDialog, paint, toolButton } from './controls.js';

const stamp = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export function draftLibrary(root, active, open) {
  const dialog = openDialog(root, 'Drafts', html`
    <p>Saved in this browser only.</p>
    <button class="writer-primary" data-action="new">${icon('square-pen')} New post</button>
    <input type="search" aria-label="Search drafts" class="form-input" placeholder="Search drafts" autofocus>
    <div class="writer-files"></div>
    <p class="form-error" role="alert"></p>
  `, 'writer-library');
  const search = dialog.querySelector('input');
  const files = dialog.querySelector('.writer-files');
  const error = dialog.querySelector('[role=alert]');
  let drafts;
  function refresh() {
    try {
      drafts = listDrafts();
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
        <div class="writer-file" data-id="${item.id}" aria-current="${String(item.id === active.id)}">
          <button data-action="open">
            <strong>${icon('file-text')}<span>${item.title || 'Untitled post'}</span></strong>
            <span>${item.content.trim().slice(0, 140) || 'Empty draft'}</span>
            <small>${stamp.format(item.updated)}</small>
          </button>
          ${toolButton('delete', 'Delete draft', 'trash-2')}
        </div>`)}
    `);
  }
  search.addEventListener('input', refresh);
  dialog.querySelector('[data-action=new]').addEventListener('click', () => {
    dialog.close();
    open(newDraft());
  });
  files.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const draft = drafts.find(item => item.id === button.closest('[data-id]').dataset.id);
    if (button.dataset.action === 'open') {
      dialog.close();
      open(draft);
      return;
    }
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
        } else if (active.id === draft.id) {
          dialog.close();
          open(newDraft());
          return;
        }
        refresh();
      } catch {
        error.textContent = 'Couldn’t delete the draft.';
      }
    });
  });
  refresh();
}
