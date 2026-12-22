import { history, historyKeymap, redo, standardKeymap, undo } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, syntaxHighlighting, syntaxTree } from '@codemirror/language';
import { languages } from '@codemirror/language-data';
import { EditorView, keymap, placeholder } from '@codemirror/view';
import { tags } from '@lezer/highlight';

const theme = EditorView.theme({
  '&': {
    fontSize: '1.125rem',
    '--md-string': '#18715d',
    '--md-keyword': '#8051ae',
  },
  '@media (prefers-color-scheme: dark)': {
    '.cm-content': {
      '--md-string': '#80cdb2',
      '--md-keyword': '#c5a2ee',
    },
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { overflow: 'visible', fontFamily: 'var(--writer-font)', lineHeight: '1.8' },
  '.cm-content': { minHeight: '40vh', padding: 0, caretColor: 'var(--writer-accent)' },
  '.cm-line': { padding: 0 },
  '.cm-placeholder': { color: 'var(--writer-muted)' },
});

const highlighting = HighlightStyle.define([
  { tag: tags.heading, fontWeight: 'bold' },
  { tag: tags.heading1, fontWeight: 'bold', fontSize: '1.25em' },
  { tag: tags.heading2, fontWeight: 'bold', fontSize: '1.125em' },
  { tag: tags.strong, fontWeight: 'bold' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through' },
  { tag: tags.quote, color: 'var(--color-text-secondary)' },
  { tag: [tags.link, tags.url, tags.function(tags.variableName), tags.labelName], color: 'var(--writer-accent)' },
  { tag: [tags.monospace, tags.string, tags.tagName], color: 'var(--md-string)' },
  { tag: [tags.keyword, tags.number, tags.bool, tags.typeName], color: 'var(--md-keyword)' },
  { tag: [tags.processingInstruction, tags.contentSeparator, tags.comment], color: 'var(--writer-muted)' },
]);

const inlineMarks = {
  bold: ['StrongEmphasis', '**'],
  italic: ['Emphasis', '_'],
  strike: ['Strikethrough', '~~'],
  code: ['InlineCode', '`'],
};

function backticks(text, minimum) {
  let length = minimum;
  for (const [run] of text.matchAll(/`+/g)) length = Math.max(length, run.length + 1);
  return '`'.repeat(length);
}

function inline(state, name) {
  const [type, mark] = inlineMarks[name];
  let { from, to } = state.selection.main;
  const selected = state.sliceDoc(from, to);
  const text = selected.trim();
  from += selected.length - selected.trimStart().length;
  to = from + text.length;

  // An empty pair has no syntax node yet. A second shortcut cancels it.
  if (!text && from >= mark.length && state.sliceDoc(from - mark.length, to + mark.length) === mark + mark) {
    return { changes: { from: from - mark.length, to: to + mark.length } };
  }

  // Match actual delimiters so italic doesn't accidentally remove half of a bold mark.
  for (let node = syntaxTree(state).resolve(from, 1); node; node = node.parent) {
    if (node.name !== type) continue;
    let start = node.firstChild.to;
    let end = node.lastChild.from;
    if (name === 'code' && /^ .* $/s.test(state.sliceDoc(start, end))) {
      start++;
      end--;
    }
    if (from === end && to === end) return { selection: { anchor: node.to } };
    if ((from === start && to === end) || (from === node.from && to === node.to)) {
      return { changes: [{ from: node.from, to: start }, { from: end, to: node.to }] };
    }
  }

  const delimiter = name === 'code' ? backticks(text, 1) : mark;
  const space = name === 'code' && /^`|`$/.test(text) ? ' ' : '';
  const anchor = from + delimiter.length + space.length;
  return {
    changes: { from, to, insert: delimiter + space + text + space + delimiter },
    selection: { anchor, head: anchor + text.length },
  };
}

function fence(state) {
  let { from, to } = state.selection.main;
  if (to > from && to === state.doc.lineAt(to).from) to--;
  const text = state.sliceDoc(from, to);
  const delimiter = backticks(text, 3);
  const before = (from > state.doc.lineAt(from).from ? '\n' : '') + delimiter + '\n';
  const after = '\n' + delimiter + (to < state.doc.lineAt(to).to ? '\n' : '');
  return {
    changes: { from, to, insert: before + text + after },
    selection: { anchor: from + before.length, head: to + before.length },
  };
}

const heading = /^(#{1,6})(?:\s+|$)/;
const list = /^(?:[-+*]|\d+[.)])\s+/;

function lineStyle(name, firstLine) {
  if (name === 'quote') return { match: /^>\s?/, active: /^>/, prefix: () => '> ' };
  if (name === 'bullet') return { match: list, active: /^[-+*]\s/, prefix: () => '- ' };
  if (name === 'ordered') return { match: list, active: /^\d+[.)]\s/, prefix: i => `${i + 1}. ` };

  let level = Number(name.at(-1));
  if (name === 'heading') {
    const current = firstLine.match(heading)?.[1].length;
    level = current === 2 ? 3 : current === 3 ? 0 : 2;
  }
  const hashes = '#'.repeat(level);
  return { match: heading, active: new RegExp(`^${hashes}(?:\\s|$)`), prefix: () => level ? hashes + ' ' : '' };
}

function block(state, name) {
  const { from, to } = state.selection.main;
  const first = state.doc.lineAt(from);
  const last = state.doc.lineAt(Math.max(from, to - 1));
  const lines = [];
  for (let i = first.number; i <= last.number; i++) lines.push(state.doc.line(i));

  const { match, active, prefix } = lineStyle(name, first.text);
  const remove = lines.every(line => active.test(line.text));
  const changes = state.changes(lines.map((line, i) => ({
    from: line.from,
    to: line.from + (line.text.match(match)?.[0].length || 0),
    insert: remove ? '' : prefix(i),
  })));
  return { changes, selection: state.selection.map(changes, 1) };
}

export function createMarkdownEditor(parent, { content = '', onChange, onLink, onImage }) {
  function command(name) {
    if (name === 'link') return onLink();
    if (name === 'image') return onImage();
    view.focus();
    if (name === 'undo') return undo(view);
    if (name === 'redo') return redo(view);
    let edit;
    if (Object.hasOwn(inlineMarks, name)) edit = inline(view.state, name);
    else if (name === 'fence') edit = fence(view.state);
    else if (/^(heading[1-6]?|quote|bullet|ordered)$/.test(name)) edit = block(view.state, name);
    else return;
    view.dispatch({ ...edit, scrollIntoView: true, userEvent: 'input.format' });
  }

  const bindings = [
    ['Mod-b', 'bold'], ['Mod-i', 'italic'], ['Mod-k', 'link'],
    ...[1, 2, 3, 4, 5, 6].map(level => [`Mod-Alt-${level}`, `heading${level}`]),
  ].map(([key, name]) => ({ key, run: () => { command(name); return true; } }));

  const view = new EditorView({
    parent,
    doc: content,
    extensions: [
      theme, syntaxHighlighting(highlighting), EditorView.lineWrapping,
      EditorView.contentAttributes.of({ 'aria-label': 'Post content', spellcheck: 'true', autocapitalize: 'sentences' }),
      placeholder('Start writing…'),
      markdown({ base: markdownLanguage, codeLanguages: languages }),
      history(), keymap.of([...bindings, ...historyKeymap, ...standardKeymap]),
      EditorView.updateListener.of(update => {
        if (update.docChanged) onChange(update.state.sliceDoc());
      }),
    ],
  });

  return {
    view,
    command,
    destroy: () => view.destroy(),
    focus: () => view.focus(),
    selection() {
      const { from, to } = view.state.selection.main;
      return view.state.sliceDoc(from, to);
    },
    insert(text) {
      view.dispatch({ ...view.state.replaceSelection(text), scrollIntoView: true, userEvent: 'input.paste' });
      view.focus();
    },
  };
}
