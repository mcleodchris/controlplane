import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import MarkdownIt from 'markdown-it';
import anchor from 'markdown-it-anchor';
import footnotes from 'markdown-it-footnote';
import alerts from 'markdown-it-github-alerts';
import figures from 'markdown-it-image-figures';
import mark from 'markdown-it-mark';
import { html, render } from '../html/html.js';
import { slug } from './post.js';
import '../../assets/styles/post-preview.css';

const site = 'https://chrismcleod.dev';
const systemTags = new Set(['posts', 'bookmark', 'notes', 'all']);
const month = new Intl.DateTimeFormat('en-GB', { year: 'numeric', month: 'long', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' });

// Match the site's config/plugins/markdown.js. Raw HTML stays inert inside
// Controlplane, where the writer has a privileged API session.
const markdown = new MarkdownIt({
  html: false,
  breaks: true,
  linkify: true,
  typographer: true,
  highlight(code, language) {
    return hljs.getLanguage(language) ? hljs.highlight(code, { language }).value : '';
  },
})
  .disable('code')
  .use(anchor, { slugify: slug, tabIndex: false })
  .use(footnotes)
  .use(mark)
  .use(alerts)
  .use(figures, { figcaption: 'title' });
markdown.linkify.set({ fuzzyLink: true });

// The alert plugin interpolates its custom title verbatim, even with html off.
const openAlert = markdown.renderer.rules.alert_open;
markdown.renderer.rules.alert_open = (tokens, index) => {
  const meta = tokens[index].meta;
  meta.title = markdown.utils.escapeHtml(meta.title);
  return openAlert(tokens, index);
};

// The site nests body headings under the post title and closes skipped levels.
markdown.core.ruler.push('post-outline', ({ tokens }) => {
  const ancestors = [];
  for (const token of tokens) {
    if (token.type === 'heading_open') {
      const level = Number(token.tag[1]);
      while (ancestors.at(-1) >= level) ancestors.pop();
      ancestors.push(level);
    }
    if (token.type === 'heading_open' || token.type === 'heading_close') {
      token.tag = 'h' + Math.min(1 + ancestors.length, 6);
    }
  }
});

function previewUrl(raw, base, isImage) {
  try {
    const url = new URL(raw, base);
    if (['https:', 'http:'].includes(url.protocol)) return url.href;
    if (!isImage && url.protocol === 'mailto:') return url.href;
  } catch {
    // While typing, a link may still be incomplete.
  }
  return null;
}

function prose(content, title) {
  // Accept only a sanitised DOM fragment. No raw-HTML path through html/render.
  const fragment = DOMPurify.sanitize(markdown.render(content), {
    RETURN_DOM_FRAGMENT: true,
    FORCE_BODY: true,
    ALLOW_DATA_ATTR: false,
    ALLOWED_TAGS: [
      'a', 'p', 'strong', 'em', 's', 'mark', 'br', 'hr', 'pre', 'code', 'span', 'div',
      'blockquote', 'ul', 'ol', 'li', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'thead',
      'tbody', 'tr', 'td', 'th', 'figure', 'figcaption', 'img', 'sup', 'section', 'svg', 'path',
    ],
    ALLOWED_ATTR: ['id', 'class', 'href', 'src', 'alt', 'title', 'start', 'viewBox', 'width', 'height', 'd'],
  });
  const base = `${site}/blog/${slug(title)}/`;
  // Keep footnotes and fragment links within the preview, away from SPA IDs.
  for (const element of fragment.querySelectorAll('[id]')) element.id = 'post-preview-' + element.id;
  for (const node of fragment.querySelectorAll('a[href], img[src]')) {
    const isImage = node.tagName === 'IMG';
    const attr = isImage ? 'src' : 'href';
    const raw = node.getAttribute(attr);
    if (!isImage && raw.startsWith('#')) {
      const id = 'post-preview-' + raw.slice(1);
      const target = fragment.getElementById(id);
      node.href = '#' + id;
      node.addEventListener('click', event => {
        event.preventDefault();
        target?.scrollIntoView({ block: 'nearest' });
      });
      continue;
    }
    const url = previewUrl(raw, base, isImage);
    if (!url) {
      node.removeAttribute(attr);
      continue;
    }
    if (isImage) {
      node.loading = 'lazy';
      node.decoding = 'async';
      node.referrerPolicy = 'no-referrer';
      node.src = url;
    } else {
      node.target = '_blank';
      node.rel = 'noopener noreferrer';
      node.href = url;
    }
  }
  return fragment;
}

/** Replace the preview in one step to preserve scroll position while typing. */
export function renderPreview(container, { title = '', content = '', tags = [], date }) {
  const published = Number.isFinite(Date.parse(date)) ? new Date(date) : new Date();
  const iso = published.toISOString();
  const article = document.createElement('article');
  render(article, html`
    <header>
      <div class="post-dateline">
        <time datetime="${iso}">${day.format(published)}</time>
        <span>by <a href="${site}" target="_blank" rel="noopener noreferrer">Chris McLeod</a></span>
      </div>
      <h1>${title.trim() || 'Untitled post'}</h1>
      <div class="post-topics">
        <a href="${site}/blog/#month-${iso.slice(0, 7)}" target="_blank" rel="noopener noreferrer">All posts in ${month.format(published)}</a>
        ${tags.filter(tag => !systemTags.has(tag)).map(tag => html`
          <a href="${site}/tags/${encodeURIComponent(tag)}/" target="_blank" rel="noopener noreferrer">#${tag}</a>
        `)}
      </div>
    </header>
    <div class="post-prose"></div>
  `);
  article.querySelector('.post-prose').append(prose(content, title));
  container.classList.add('post-preview');
  container.replaceChildren(article);
}
