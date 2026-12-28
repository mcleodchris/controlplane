import { imagesApi } from '../../lib/api/images.js';
import { html, render } from '../../lib/html/html.js';

export const imagePager = html`
  <div class="image-pager text-center">
    <div role="status"></div>
    <div hidden><button type="button" class="btn btn-secondary mt-sm">Load more photos</button></div>
  </div>
`;

// Older Mage versions ignore paging parameters and return the whole library.
function matches(image, q) {
  const url = typeof image === 'string' ? image : image.original || image.url || image.originalUrl;
  return [url, image.createdAt, image.creationDate, image.alt].join(' ').toLowerCase().includes(q.toLowerCase());
}

export function bindImagePages(grid, cards, { filter, reset, empty = 'Upload images in Photos first.' } = {}) {
  const pager = grid.parentElement.querySelector('.image-pager');
  const status = pager.querySelector('[role=status]');
  const more = pager.querySelector('button');
  let offset = 0;
  let controller;
  let timer;
  let library;

  async function load() {
    controller = new AbortController();
    const { signal } = controller;
    const q = filter?.value.trim();
    more.disabled = true;
    status.textContent = 'Loading photos…';
    try {
      const page = library ?? await imagesApi.list({ offset, q, signal });
      if (signal.aborted || !grid.isConnected) return;
      if (Array.isArray(page)) library = page;
      const images = library && q ? library.filter(image => matches(image, q)) : library ?? page.images;
      const start = grid.childElementCount;
      const batch = document.createElement('template');
      render(batch, html`${cards(images)}`);
      grid.append(batch.content);
      const count = grid.childElementCount;
      render(status, count
        ? html`<span class="sr-only">${count} ${count === 1 ? 'photo' : 'photos'} shown.</span>`
        : html`${q ? 'No matching images.' : empty}`);
      // Keep keyboard navigation on the new cards unless the user has moved on.
      if (offset && [more, document.body].includes(document.activeElement)) grid.children[start]?.focus();
      offset = page.nextOffset ?? null;
      more.parentElement.hidden = offset === null;
      more.textContent = 'Load more photos';
    } catch {
      if (signal.aborted || !grid.isConnected) return;
      status.textContent = 'Couldn’t load photos.';
      more.textContent = 'Retry';
      more.parentElement.hidden = false;
    }
    more.disabled = false;
  }

  function cancel() {
    clearTimeout(timer);
    controller?.abort();
  }

  function search() {
    cancel();
    offset = 0;
    reset();
    grid.replaceChildren();
    grid.scrollTop = 0;
    more.parentElement.hidden = true;
    status.textContent = 'Searching…';
    if (library) load();
    else timer = setTimeout(load, 250);
  }

  filter?.addEventListener('input', search);
  more.addEventListener('click', load);
  load();
  return () => {
    cancel();
    filter?.removeEventListener('input', search);
    more.removeEventListener('click', load);
  };
}
