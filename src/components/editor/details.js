import { openaiApi } from '../../lib/api/openai.js';
import { aiField, bindGeneration } from './aiField.js';
import { html } from '../../lib/html/html.js';
import { publishApi } from '../../lib/api/publish.js';
import { postFields, slug } from '../../lib/editor/post.js';
import { removeDraft } from '../../lib/editor/drafts.js';
import { openDialog } from './controls.js';

function localTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export function postDetails(root, { draft, publishing, update, onPublished }) {
  const hasContent = Boolean(draft.content.trim());
  const dialog = openDialog(root, publishing ? 'Publish post' : 'Post details', html`
    <form>
      <label>Title<input class="form-input" name="title" value="${draft.title}" autofocus></label>
      <p class="writer-path"></p>
      <label>Tags<input class="form-input" name="tags" value="${draft.tags}" placeholder="Separate tags with commas"></label>
      ${aiField({
        name: 'description',
        label: 'Description',
        placeholder: 'Optional summary for search and social previews',
        value: draft.description,
        hint: hasContent
          ? 'Generating sends the title and Markdown to your AI provider via Mage.'
          : 'Write some post content to generate a description.',
      })}
      <label>Post date<input type="datetime-local" class="form-input" name="date" value="${localTime(draft.date)}">
        <small>Leave blank to use the time you publish. Setting a date won’t schedule publication.</small>
      </label>
      ${publishing && html`<p>Publishing adds this post to your site repository and removes the local draft.</p>`}
      <p class="form-error" role="alert"></p>
      <footer>
        <button type="button" class="btn btn-ghost" data-action="close">Cancel</button>
        <button type="submit" class="writer-primary">${publishing ? 'Publish post' : 'Save changes'}</button>
      </footer>
    </form>
  `);
  const form = dialog.querySelector('form');
  const { title, tags, description, date } = form.elements;
  const resetDescription = bindGeneration(dialog, description,
    () => openaiApi.generatePostDescription(title.value.trim(), draft.content),
    () => hasContent);
  title.addEventListener('input', resetDescription);
  const path = form.querySelector('.writer-path');
  const error = form.querySelector('[role=alert]');
  const submit = form.querySelector('[type=submit]');
  const fields = () => ({
    title: title.value.trim(),
    tags: tags.value,
    description: description.value,
    date: date.value ? new Date(date.value).toISOString() : '',
  });
  let applied = fields();
  const showPath = () => {
    const name = slug(title.value.trim());
    path.textContent = name ? `chrismcleod.dev/blog/${name}/` : '';
  };
  showPath();
  title.addEventListener('input', showPath);
  // Editing a title or tag and hitting Return must not commit a post.
  form.addEventListener('keydown', event => {
    if (publishing && event.key === 'Enter' && event.target.matches('input')) event.preventDefault();
  });
  dialog.addEventListener('cancel', event => {
    if (form.getAttribute('aria-busy') === 'true') event.preventDefault();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    applied = fields();
    const saved = update(applied);
    if (!publishing) {
      dialog.close();
      return;
    }
    const post = postFields(saved);
    if (!slug(post.title) || !post.content.trim()) {
      error.textContent = !slug(post.title) ? 'Add a title that can form a URL.' : 'Write some content before publishing.';
      return;
    }
    error.textContent = '';
    form.setAttribute('aria-busy', 'true');
    submit.textContent = 'Publishing…';
    dialog.querySelectorAll('input, textarea, button').forEach(el => { el.disabled = true; });
    let response;
    try {
      response = await publishApi.publishBlog(post);
      if (!response?.url) throw new Error('Mage didn’t confirm the post URL. Check your repository before retrying.');
    } catch (err) {
      dialog.querySelectorAll('input, textarea, button').forEach(el => { el.disabled = false; });
      form.removeAttribute('aria-busy');
      submit.textContent = 'Publish post';
      error.textContent = err.message || 'Couldn’t publish this post.';
      return;
    }

    // A newer edit in a second tab must survive completion of this request.
    let removed = false;
    try {
      removed = removeDraft(saved);
    } catch {
      // The commit succeeded. Never invite a second submission for a storage error.
    }
    if (!root.isConnected) return;
    dialog.close();
    onPublished();
    openDialog(root, 'Post sent to your site', html`
      <p>${post.title} will be available when the site finishes building.</p>
      <a class="writer-path" href="${response.url}" target="_blank" rel="noopener noreferrer">${response.url}</a>
      ${!removed && html`<p>Check your local drafts. A separate copy may still be saved.</p>`}
      <footer><button data-action="close" class="writer-primary">Done</button></footer>
    `);
  });

  // A 401 can detach the editor before the route's cleanup runs.
  // Check dialog.open so explicit Cancel still discards the edits.
  return () => {
    if (!dialog.open || form.hasAttribute('aria-busy')) return;
    const current = fields();
    if (Object.keys(current).some(key => current[key] !== applied[key])) return current;
  };
}
