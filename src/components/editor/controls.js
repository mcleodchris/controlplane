import {
  createIcons, FolderOpen, SquarePen, Columns2, BookOpen, PenLine, SlidersHorizontal,
  Maximize2, Minimize2, ArrowUpRight, ArrowLeft, Tags, CalendarDays, Keyboard, Heading,
  Bold, Italic, Strikethrough, Link2, Image, Quote, Code, SquareCode, List, ListOrdered,
  Undo2, Redo2, HardDrive, Download, CircleCheck, X, Trash2, FileText, Sparkles,
} from 'lucide';
import { html, render } from '../../lib/html/html.js';

export function paint(element, view) {
  render(element, view);
  createIcons({
    root: element,
    attrs: { width: 18, height: 18, 'stroke-width': 1.8 },
    icons: {
      FolderOpen, SquarePen, Columns2, BookOpen, PenLine, SlidersHorizontal,
      Maximize2, Minimize2, ArrowUpRight, ArrowLeft, Tags, CalendarDays, Keyboard, Heading,
      Bold, Italic, Strikethrough, Link2, Image, Quote, Code, SquareCode, List, ListOrdered,
      Undo2, Redo2, HardDrive, Download, CircleCheck, X, Trash2, FileText, Sparkles,
    },
  });
}

export const icon = name => html`<i data-lucide="${name}"></i>`;

function shortcut(keys) {
  if (!/Mac|iPhone|iPad/.test(navigator.platform)) return 'Ctrl+' + keys;
  const modifier = keys.startsWith('Shift+') ? '⇧' : keys.startsWith('Alt+') ? '⌥' : '';
  return modifier + '⌘' + keys.split('+').at(-1);
}
const tools = [
  ['undo', 'Undo', 'undo-2', 'Z'],
  ['redo', 'Redo', 'redo-2', 'Shift+Z'],
  null,
  ['heading', 'Cycle heading level', 'heading'],
  ['bold', 'Bold', 'bold', 'B'],
  ['italic', 'Italic', 'italic', 'I'],
  ['strike', 'Strikethrough', 'strikethrough'],
  null,
  ['link', 'Insert link', 'link-2', 'K'],
  ['image', 'Insert image', 'image'],
  ['quote', 'Blockquote', 'quote'],
  ['code', 'Inline code', 'code'],
  ['fence', 'Code block', 'square-code'],
  null,
  ['bullet', 'Bulleted list', 'list'],
  ['ordered', 'Numbered list', 'list-ordered'],
];

export function toolButton(action, label, glyph, key) {
  const title = key ? `${label} (${shortcut(key)})` : label;
  return html`<button type="button" class="writer-tool" data-action="${action}"
    title="${title}" aria-label="${label}">${icon(glyph)}</button>`;
}

export const workspace = html`
  <section class="writer" aria-label="Blog post editor" data-mode="write">
    <header class="writer-top">
      <div class="writer-actions">
        <a class="writer-tool" data-link href="/" title="Dashboard" aria-label="Back to dashboard">${icon('arrow-left')}</a>
        <span class="writer-divider"></span>
        <button data-action="drafts" class="writer-tool" aria-label="Drafts" title="Drafts">
          ${icon('folder-open')}<span>Drafts</span>
        </button>
        ${toolButton('new', 'New post', 'square-pen')}
      </div>
      <div class="writer-modes" role="group" aria-label="Editor view">
        ${[['write', 'pen-line', 'Write'], ['split', 'columns-2', 'Split'], ['preview', 'book-open', 'Preview']]
          .map(([mode, glyph, name]) => html`
            <button type="button" data-mode="${mode}" aria-label="${name}" title="${name}"
              aria-pressed="${String(mode === 'write')}">${icon(glyph)}<span>${name}</span></button>`)}
      </div>
      <div class="writer-actions">
        ${toolButton('focus', 'Focus mode', 'maximize-2', 'Shift+F')}
        ${toolButton('settings', 'Post details', 'sliders-horizontal')}
        <button class="writer-primary" data-action="publish">Publish ${icon('arrow-up-right')}</button>
      </div>
    </header>
    <div class="writer-toolbar" role="group" aria-label="Markdown formatting">
      ${tools.map(tool => tool ? toolButton(...tool) : html`<span class="writer-divider"></span>`)}
    </div>
    <div class="writer-panes">
      <div class="writer-source">
        <div class="writer-paper">
          <textarea rows="1" aria-label="Post title" placeholder="Post title" class="writer-title"></textarea>
          <div class="writer-meta">
            <button data-action="settings" title="Change post date" aria-label="Change post date">
              ${icon('calendar-days')}<span class="writer-date"></span>
            </button>
            <span class="writer-divider"></span>
            <label>${icon('tags')}<input type="text" aria-label="Tags, separated by commas"
              title="Separate tags with commas" placeholder="Add tags" class="writer-tags"></label>
          </div>
          <div class="writer-body"></div>
        </div>
      </div>
      <div class="writer-preview" role="region" aria-label="Site preview" tabindex="0"></div>
    </div>
    <footer class="writer-foot">
      <button data-action="save" title="Save draft on this device (${shortcut('S')})"></button>
      <div class="writer-stats"><span class="writer-count"></span><span class="writer-time"></span></div>
      <div class="writer-actions">
        ${toolButton('download', 'Download Markdown', 'download')}
        ${toolButton('shortcuts', 'Keyboard shortcuts', 'keyboard')}
      </div>
    </footer>
    ${toolButton('exit', 'Exit focus mode (Esc)', 'minimize-2')}
    <div class="writer-warning" role="alert" hidden>
      Couldn’t save locally. Download a copy before leaving.
      <button data-action="download">Download Markdown</button>
    </div>
  </section>
`;

export function openDialog(root, heading, body, className = '') {
  const dialog = document.createElement('dialog');
  dialog.className = `writer-dialog ${className}`;
  dialog.setAttribute('aria-label', heading);
  paint(dialog, html`
    <header>
      <h2>${heading}</h2>
      ${toolButton('close', 'Close', 'x')}
    </header>
    ${body}
  `);
  root.append(dialog);
  dialog.addEventListener('click', event => {
    if (event.target.closest('[data-action="close"]')) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
  return dialog;
}

export function shortcuts(root) {
  const keys = [
    ['Bold', 'B'], ['Italic', 'I'], ['Heading 1–6', 'Alt+1–6'], ['Insert link', 'K'],
    ['Undo', 'Z'], ['Redo', 'Shift+Z'], ['Save draft', 'S'], ['Focus mode', 'Shift+F'],
  ];
  openDialog(root, 'Keyboard shortcuts', html`<dl class="writer-keys">
    ${keys.map(([name, key]) => html`<dt>${name}</dt><dd><kbd>${shortcut(key)}</kbd></dd>`)}
    <dt>Exit focus mode</dt><dd><kbd>Esc</kbd></dd>
  </dl>`);
}
