import { micropubApi } from '../lib/api/micropub.js';
import { slug } from '../lib/editor/post.js';
import { html, render } from '../lib/html/html.js';
import { store } from '../lib/state/store.js';

function isWebUrl(value) {
  if (typeof value !== 'string') return false;
  if (!/^https?:\/\/[^/\\]/i.test(value) || /[\s\\\p{Cc}]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch {
    return false;
  }
}

let interruptedDraft;

export const BookmarksPage = {
  get hasInterruptedDraft() {
    return Boolean(interruptedDraft);
  },

  destroy() {
    // A 401 replaces the layout before the request's catch handler runs.
    if (store.getState('auth').expired) interruptedDraft = this._readDraft();
    this._readDraft = null;
  },

  render(container) {
    render(container, html`
      <div class="animate-fade-in">
        <h1 class="page-title">Add a Bookmark</h1>
        <form id="bookmark-form" class="card">
          <fieldset class="flex flex-col gap-md">
            <div class="form-group">
              <label class="form-label" for="bookmark-url">URL</label>
              <input class="form-input" id="bookmark-url" name="url" type="url" required
                placeholder="https://example.com/article" autocapitalize="off" spellcheck="false" />
            </div>
            <div class="form-group">
              <label class="form-label" for="bookmark-title">Title</label>
              <input class="form-input" id="bookmark-title" name="title" required
                placeholder="Paste a URL above or type a title" aria-describedby="bookmark-title-hint bookmark-path" />
              <span class="form-hint">
                <span id="bookmark-title-hint" aria-live="polite"></span>
                <span id="bookmark-path"></span>
              </span>
            </div>
            <div class="form-group">
              <label class="form-label" for="bookmark-comment">Comment (optional)</label>
              <textarea class="form-input form-textarea" id="bookmark-comment" name="comment"
                placeholder="What made this worth bookmarking?" rows="4"></textarea>
              <span class="form-hint">Supports Markdown</span>
            </div>
            <div class="grid grid-cols-2">
              <div class="form-group">
                <label class="form-label" for="bookmark-tags">Tags (optional)</label>
                <input class="form-input" id="bookmark-tags" name="tags" placeholder="reading, web design" />
                <span class="form-hint">Separate tags with commas</span>
              </div>
              <div class="form-group">
                <label class="form-label" for="bookmark-date">Publication date (optional)</label>
                <input class="form-input" id="bookmark-date" name="date" type="datetime-local" />
                <span class="form-hint">Defaults to now. Publishes immediately.</span>
              </div>
            </div>
            <div class="form-error" role="alert"></div>
            <div class="flex gap-sm" style="flex-wrap: wrap;">
              <button class="btn btn-primary" type="submit">Publish Bookmark</button>
              <button class="btn btn-secondary" type="reset">Clear</button>
            </div>
          </fieldset>
          <div role="status"></div>
        </form>
      </div>
    `);

    const form = container.querySelector('#bookmark-form');
    const { url, title, comment, tags, date } = form.elements;
    const path = form.querySelector('#bookmark-path');
    const hint = form.querySelector('#bookmark-title-hint');
    const fields = form.querySelector('fieldset');
    const submit = form.querySelector('[type=submit]');
    const error = form.querySelector('[role=alert]');
    const status = form.querySelector('[role=status]');

    let revision = 0;
    let autoTitle = '';
    const invalidateLookup = () => {
      revision++;
      hint.textContent = '';
    };
    const updatePath = () => {
      const name = slug(title.value.trim());
      path.textContent = name ? `chrismcleod.dev/bookmarks/${name}/` : '';
    };
    const clearFeedback = () => {
      error.textContent = '';
      status.textContent = '';
    };

    // Read the controls directly since the fieldset is disabled during publication.
    this._readDraft = () => ({
      url: url.value, title: title.value, comment: comment.value,
      tags: tags.value, date: date.value, autoTitle,
    });
    if (interruptedDraft) {
      url.value = interruptedDraft.url;
      title.value = interruptedDraft.title;
      comment.value = interruptedDraft.comment;
      tags.value = interruptedDraft.tags;
      date.value = interruptedDraft.date;
      autoTitle = interruptedDraft.autoTitle;
      interruptedDraft = null;
      updatePath();
    }

    form.addEventListener('input', clearFeedback);
    form.addEventListener('reset', () => {
      clearFeedback();
      invalidateLookup();
      autoTitle = '';
      path.textContent = '';
    });
    title.addEventListener('input', () => {
      invalidateLookup();
      autoTitle = '';
      updatePath();
    });

    // The input event sees the full URL after the browser has inserted the paste.
    url.addEventListener('input', async event => {
      invalidateLookup();
      if (autoTitle && title.value === autoTitle) {
        title.value = '';
        updatePath();
      }
      autoTitle = '';
      const target = url.value.trim();
      if (event.inputType !== 'insertFromPaste' || title.value || !isWebUrl(target)) return;

      const request = revision;
      hint.textContent = 'Fetching page title…';
      const suggestion = await micropubApi.fetchBookmarkTitle(target).catch(() => '');
      if (request !== revision || !form.isConnected || title.value || url.value.trim() !== target) return;
      if (!suggestion) {
        hint.textContent = 'Couldn’t fetch the page title. Enter a title to continue.';
        return;
      }
      hint.textContent = '';
      autoTitle = suggestion;
      title.value = suggestion;
      updatePath();
    });

    // Pressing Return while editing a field mustn't accidentally publish.
    form.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.matches('input')) event.preventDefault();
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (fields.disabled) return;
      clearFeedback();
      const target = url.value.trim();
      const name = title.value.trim();
      if (!isWebUrl(target)) {
        error.textContent = 'Enter an HTTP or HTTPS URL without a username or password.';
        url.focus({ preventScroll: true });
        return;
      }
      const identity = slug(name);
      if (!identity || /^[01]$/.test(identity)) {
        error.textContent = 'Choose a title that can form a unique bookmark URL.';
        title.focus({ preventScroll: true });
        return;
      }

      invalidateLookup();
      fields.disabled = true;
      form.setAttribute('aria-busy', 'true');
      submit.textContent = 'Publishing…';
      try {
        const result = await micropubApi.createBookmark({
          url: target,
          name,
          content: comment.value.trim() ? comment.value : '',
          tags: tags.value.split(',').map(tag => tag.trim()).filter(Boolean),
          published: date.value ? new Date(date.value).toISOString() : undefined,
        });
        if (!result?.accepted) {
          throw new Error('Mage didn’t confirm publication. Check your site repository before retrying.');
        }
        form.reset();
        render(status, html`
          <p class="mt-md">
            Bookmark saved. It will appear after the site builds.
            ${isWebUrl(result.location) && html`
              <a href="${result.location}" target="_blank" rel="noopener noreferrer">View bookmark</a>
            `}
          </p>
        `);
        status.scrollIntoView({ block: 'nearest' });
      } catch (err) {
        error.textContent = err.data?.error_description || err.message || 'Couldn’t publish this bookmark.';
      } finally {
        fields.disabled = false;
        form.removeAttribute('aria-busy');
        submit.textContent = 'Publish Bookmark';
      }
    });
  },
};
