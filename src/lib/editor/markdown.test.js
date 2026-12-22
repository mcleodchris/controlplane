// @vitest-environment happy-dom
import { languages } from '@codemirror/language-data';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMarkdownEditor } from './markdown.js';

let editor;

function open(content, anchor = 0, head = anchor) {
  const callbacks = { onChange: vi.fn(), onLink: vi.fn(), onImage: vi.fn() };
  editor = createMarkdownEditor(document.body, { content, ...callbacks });
  editor.view.dispatch({ selection: { anchor, head } });
  return callbacks;
}

function shortcut(key, altKey = false) {
  const mac = /Mac/.test(navigator.platform);
  const event = new KeyboardEvent('keydown', {
    key, altKey, ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true,
  });
  editor.view.contentDOM.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(true);
}

// happy-dom fires selectionchange synchronously during CodeMirror's DOM updates.
const ignoreSelectionChange = event => event.stopImmediatePropagation();
beforeEach(() => document.addEventListener('selectionchange', ignoreSelectionChange));
afterEach(() => {
  editor?.destroy();
  document.removeEventListener('selectionchange', ignoreSelectionChange);
});

describe('Markdown editor', () => {
  it('presents a labelled, wrapping Markdown textbox and highlights without interpreting HTML', () => {
    const { onChange } = open('## Title\n\n**Bold** <img src="x">');
    const box = document.querySelector('[role=textbox]');
    expect(box.getAttribute('aria-label')).toBe('Post content');
    expect(box.classList.contains('cm-lineWrapping')).toBe(true);
    expect(box.querySelector('img')).toBeNull();
    expect([...box.querySelectorAll('span')].some(span => span.textContent === 'Bold')).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('toggles emphasis while retaining the selected text and excluding surrounding spaces', () => {
    const { onChange } = open('Read this now', 4, 10);
    shortcut('b');
    expect(editor.selection()).toBe('this');
    expect(onChange).toHaveBeenLastCalledWith('Read **this** now');
    shortcut('i');
    expect(onChange).toHaveBeenLastCalledWith('Read **_this_** now');
    shortcut('i');
    shortcut('b');
    expect(onChange).toHaveBeenLastCalledWith('Read this now');
    expect(editor.selection()).toBe('this');
  });

  it('highlights code in a fenced block using its language identifier', async () => {
    await languages.find(language => language.name === 'JavaScript').load();
    open('```js\nconst count = 42;\n```');
    const tokens = [...editor.view.contentDOM.querySelectorAll('span')].map(span => span.textContent);
    expect(tokens).toContain('const');
    expect(tokens).toContain('42');
  });

  it('can start and finish typing a bold phrase at the cursor', () => {
    open('Try ', 4);
    shortcut('i');
    shortcut('i');
    expect(editor.view.state.sliceDoc()).toBe('Try ');
    shortcut('b');
    editor.insert('this');
    shortcut('b');
    editor.insert('.');
    expect(editor.view.state.sliceDoc()).toBe('Try **this**.');
  });

  it('retains the selection across a link or image dialog, with undo and redo', () => {
    const { onLink, onImage } = open('See here.', 4, 8);
    shortcut('k');
    expect(onLink).toHaveBeenCalledOnce();
    expect(editor.selection()).toBe('here');
    editor.insert('[here](/blog/here/)');
    editor.command('undo');
    expect(editor.view.state.sliceDoc()).toBe('See here.');
    editor.command('redo');
    expect(editor.view.state.sliceDoc()).toBe('See [here](/blog/here/).');
    editor.command('image');
    expect(onImage).toHaveBeenCalledOnce();
  });

  it('cycles heading levels, sets specific levels by shortcut and toggles them off', () => {
    open('Intro\nSection', 6);
    for (const title of ['## Section', '### Section', 'Section']) {
      editor.command('heading');
      expect(editor.view.state.sliceDoc()).toBe('Intro\n' + title);
    }
    shortcut('6', true);
    expect(editor.view.state.sliceDoc()).toBe('Intro\n###### Section');
    shortcut('6', true);
    expect(editor.view.state.sliceDoc()).toBe('Intro\nSection');
  });

  it('changes only the selected lines, excluding a trailing newline', () => {
    open('one\ntwo\nthree', 0, 8);
    editor.command('ordered');
    expect(editor.view.state.sliceDoc()).toBe('1. one\n2. two\nthree');
    editor.command('bullet');
    expect(editor.view.state.sliceDoc()).toBe('- one\n- two\nthree');
    editor.command('bullet');
    editor.command('quote');
    expect(editor.view.state.sliceDoc()).toBe('> one\n> two\nthree');
  });

  it('uses a long enough code fence to contain literal backticks', () => {
    open('text ```js', 5, 10);
    editor.command('fence');
    expect(editor.view.state.sliceDoc()).toBe('text \n````\n```js\n````');
    expect(editor.selection()).toBe('```js');
  });

  it('keeps inline backticks intact when applying and removing code formatting', () => {
    open('See `sample', 4, 11);
    editor.command('code');
    expect(editor.view.state.sliceDoc()).toBe('See `` `sample ``');
    editor.command('code');
    expect(editor.view.state.sliceDoc()).toBe('See `sample');
  });
});
