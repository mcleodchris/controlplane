import { openaiApi } from '../../lib/api/openai.js';
import { aiField, bindGeneration } from './aiField.js';
import { bindImagePages, imagePager } from '../common/ImagePages.js';
import { publishApi } from '../../lib/api/publish.js';
import { html, render } from '../../lib/html/html.js';
import { openDialog } from './controls.js';

function webUrl(value) {
  try {
    const url = new URL(value);
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
  } catch {
    // A search term is usually not a URL.
  }
}

function linkMarkdown(text, url, caption) {
  const label = text.replace(/([\\[\]`*_<>])/g, '\\$1').replace(/\s*\n\s*/g, ' ');
  const path = url.replaceAll('(', '%28').replaceAll(')', '%29');
  const title = caption ? ` "${caption.replace(/["\\]/g, '\\$&')}"` : '';
  return `[${label}](${path}${title})`;
}

// A double-click can select adjacent spaces. Keep them outside the link.
function replaceSelection(editor, markdown) {
  const text = editor.selection();
  const start = text.slice(0, text.length - text.trimStart().length);
  const end = text.trim() ? text.slice(text.trimEnd().length) : '';
  editor.insert(start + markdown + end);
}

export async function insertLink(root, editor) {
  const dialog = openDialog(root, 'Insert link', html`
    <form>
      <label>Link text<input class="form-input" name="label" placeholder="Use the post title"></label>
      <label>Destination<input class="form-input" name="query" autocomplete="off" autofocus
        placeholder="Search posts or paste a URL" role="combobox" aria-autocomplete="list"
        aria-controls="post-matches" aria-expanded="false"></label>
      <div class="writer-results" id="post-matches" role="listbox" aria-label="Matching posts"></div>
      <p role="status"></p>
      <footer><button class="writer-primary" disabled>Insert link</button></footer>
    </form>
  `);
  const form = dialog.querySelector('form');
  const { query, label } = form.elements;
  const results = dialog.querySelector('[role=listbox]');
  const status = dialog.querySelector('[role=status]');
  const submit = form.querySelector('button');
  label.value = editor.selection().trim();
  let posts = [];
  let matches = [];
  let index = 0;
  let fallback = 'Loading posts…';

  function choose(next) {
    index = next;
    const selected = matches[index];
    for (const option of results.children) {
      option.setAttribute('aria-selected', String(Number(option.dataset.index) === index));
    }
    if (selected) query.setAttribute('aria-activedescendant', results.children[index].id);
    else query.removeAttribute('aria-activedescendant');
    label.placeholder = selected?.title || 'Use the URL';
    submit.disabled = !selected && !webUrl(query.value);
  }

  function search() {
    const term = query.value.trim().toLowerCase();
    const url = webUrl(query.value);
    matches = url ? [] : posts.filter(post =>
      term.split(/\s+/).every(word => post.key.includes(word)),
    ).slice(0, 30);
    render(results, html`${matches.map(({ title, url }, i) => html`
      <button type="button" role="option" tabindex="-1" data-index="${i}" id="post-match-${i}">
        <strong>${title}</strong><small>${new URL(url).pathname}</small>
      </button>`)}`);
    results.scrollTop = 0;
    query.setAttribute('aria-expanded', String(matches.length > 0));
    status.textContent = url || matches.length ? '' : fallback;
    choose(0);
  }

  function insert() {
    const post = matches[index];
    const url = post?.url || webUrl(query.value);
    if (!url) return;
    dialog.close();
    replaceSelection(editor, linkMarkdown(label.value.trim() || post?.title || url, url));
  }

  query.addEventListener('input', search);
  query.addEventListener('keydown', event => {
    if (!matches.length || !['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    const offset = event.key === 'ArrowDown' ? 1 : -1;
    choose((index + offset + matches.length) % matches.length);
    results.children[index].scrollIntoView({ block: 'nearest' });
  });
  results.addEventListener('click', event => {
    const option = event.target.closest('[data-index]');
    if (!option) return;
    choose(Number(option.dataset.index));
    insert();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    insert();
  });
  search();
  try {
    posts = (await publishApi.listPosts()).filter(post => webUrl(post.url) && post.title)
      .map(({ title, url }) => ({ title, url: webUrl(url), key: `${title} ${url}`.toLowerCase() }));
    fallback = 'No matching posts. Try a different title or paste a URL.';
  } catch {
    fallback = 'Couldn’t load your posts. You can still paste a URL.';
  }
  if (dialog.open) search();
}

function galleryImage(image) {
  const url = webUrl(typeof image === 'string' ? image : image.original || image.url || image.originalUrl);
  if (!url) return;
  const meta = image.metadata;
  const thumb = webUrl(meta?.avif?.[0]?.url || meta?.webp?.[0]?.url || meta?.jpeg?.[0]?.url);
  const name = new URL(url).pathname.split('/').pop();
  return { url, thumb: thumb || url, name, alt: image.alt || '' };
}

export function insertImage(root, editor, signal) {
  const dialog = openDialog(root, 'Insert image', html`
    <form>
      <input class="form-input" type="search" name="filter" maxlength="200" aria-label="Search uploads"
        placeholder="Search by file name, date or alt text" autofocus>
      <div class="writer-gallery" role="group" aria-label="Mage uploads"></div>
      ${imagePager}
      ${aiField({
        name: 'alt',
        label: 'Alt text',
        placeholder: 'Describe the image',
        hint: 'Generating sends the selected image to your AI provider via Mage.',
      })}
      <label>Caption<input class="form-input" name="caption" placeholder="Optional"></label>
      <footer><button class="writer-primary" disabled>Insert image</button></footer>
    </form>
  `, 'writer-images');
  const form = dialog.querySelector('form');
  const { filter, alt, caption } = form.elements;
  const submit = form.querySelector('button.writer-primary');
  const gallery = dialog.querySelector('.writer-gallery');
  const selection = editor.selection().trim();
  alt.value = selection;
  let selected;
  const resetAlt = bindGeneration(dialog, alt,
    () => openaiApi.generateAltText(selected.url), () => Boolean(selected));
  const matches = [];
  const stop = bindImagePages(gallery, page => {
    const start = matches.length;
    const items = page.map(galleryImage).filter(Boolean);
    matches.push(...items);
    return items.map((item, i) => html`
      <button type="button" data-index="${start + i}" aria-pressed="false" title="${item.name}">
        <img loading="lazy" src="${item.thumb}" alt="${item.alt || item.name}">
      </button>`);
  }, {
    filter,
    reset() {
      matches.length = 0;
      if (selected) alt.value = selection;
      selected = null;
      resetAlt();
      submit.disabled = true;
    },
  });
  signal.addEventListener('abort', stop, { once: true });
  dialog.addEventListener('close', () => {
    signal.removeEventListener('abort', stop);
    stop();
  }, { once: true });
  gallery.addEventListener('click', event => {
    const option = event.target.closest('[data-index]');
    if (!option || selected === matches[option.dataset.index]) return;
    gallery.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
    option.setAttribute('aria-pressed', 'true');
    selected = matches[option.dataset.index];
    alt.value = selection || selected.alt;
    resetAlt();
    submit.disabled = false;
    alt.focus();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!selected || submit.disabled) return;
    dialog.close();
    const title = caption.value.trim();
    const markdown = '!' + linkMarkdown(alt.value.trim(), selected.url, title);
    if (!title) return replaceSelection(editor, markdown);
    // The site's Markdown renderer only gives standalone images a figcaption.
    const { state } = editor.view;
    const { from, to } = state.selection.main;
    const before = state.sliceDoc(0, from);
    const after = state.sliceDoc(to);
    const prefix = !before || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const suffix = !after || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    editor.insert(prefix + markdown + suffix);
  });
}
