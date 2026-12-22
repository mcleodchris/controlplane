import { html } from '../../lib/html/html.js';
import { icon } from './controls.js';

export function aiField({ name, label, placeholder, hint, value = '' }) {
  return html`
    <div class="writer-ai">
      <div class="writer-ai-heading">
        <label for="post-${name}">${label}</label>
        <button type="button" class="writer-undo" hidden>Undo</button>
        <button type="button" class="writer-generate" aria-describedby="${name}-hint" disabled>
          ${icon('sparkles')}<span>Generate with AI</span>
        </button>
      </div>
      <textarea class="form-input" id="post-${name}" name="${name}" rows="3"
        placeholder="${placeholder}">${value}</textarea>
      <small id="${name}-hint" role="status">${hint}</small>
    </div>
  `;
}

// Each dialog has a single assisted field. Invalidate pending results whenever
// the writer edits it, changes the source, or switches to another image.
export function bindGeneration(dialog, field, generate, available) {
  const group = field.closest('.writer-ai');
  const button = group.querySelector('.writer-generate');
  const undo = group.querySelector('.writer-undo');
  const status = group.querySelector('[role=status]');
  const submit = dialog.querySelector('form .writer-primary');
  const hint = status.textContent;
  let revision = 0;
  let previous;
  let generating = false;

  function busy(pending) {
    button.disabled = pending || !available();
    if (pending === generating) return;
    generating = pending;
    submit.disabled = pending;
    button.querySelector('span').textContent = pending ? 'Generating…' : 'Generate with AI';
    button.setAttribute('aria-busy', String(pending));
    undo.disabled = pending;
  }

  function reset() {
    revision++;
    previous = undefined;
    undo.hidden = true;
    if (status.textContent !== hint) status.textContent = hint;
    status.classList.remove('form-error');
    busy(false);
  }

  field.addEventListener('input', reset);
  undo.addEventListener('click', () => {
    field.value = previous;
    reset();
    field.focus();
  });
  button.addEventListener('click', async () => {
    const request = ++revision;
    const current = () => request === revision && dialog.open && dialog.isConnected;
    status.textContent = 'Generating a suggestion…';
    status.classList.remove('form-error');
    busy(true);
    try {
      const result = await generate();
      if (!current()) return;
      if (typeof result !== 'string' || !result.trim()) throw new Error('Empty AI response');
      previous ??= field.value;
      field.value = result.trim().replace(/\s+/g, ' ');
      undo.hidden = false;
      status.textContent = 'Review the suggestion and edit it as needed.';
    } catch {
      if (!current()) return;
      status.textContent = 'Couldn’t generate text. Try again or write your own.';
      status.classList.add('form-error');
    } finally {
      if (current()) busy(false);
    }
  });
  reset();
  return reset;
}
