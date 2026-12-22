// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { renderPreview } from './preview.js';

function preview(content, fields = {}) {
  const container = document.createElement('section');
  renderPreview(container, { title: 'A/B', date: '2026-10-04T14:21:52.741Z', content, ...fields });
  return container;
}

it('mirrors the blog dateline, topics, heading hierarchy and local footnote links', () => {
  const post = preview('# Install\n\n#### On/Off\n\nSee [this](#on-off).[^1]\n\n[^1]: Notes.', {
    tags: ['posts', 'how-to', 'linux'],
  });
  expect(post.querySelector('h1').textContent).toBe('A/B');
  expect(post.querySelector('time').textContent).toBe('4 October 2026');
  expect(post.querySelector('.post-topics').textContent).toContain('#how-to');
  expect(post.querySelector('.post-topics').textContent).not.toContain('#posts');
  expect(post.querySelector('h2').textContent).toBe('Install');
  expect(post.querySelector('h3').id).toBe('post-preview-on-off');
  expect(post.querySelector('.post-prose a').getAttribute('href')).toBe('#post-preview-on-off');
  expect(post.querySelector('.footnote-ref a').hash).toBe('#' + post.querySelector('.footnote-item').id);
  renderPreview(post, { content: 'Second paragraph.' });
  expect(post.querySelectorAll('article')).toHaveLength(1);
  expect(post.querySelector('.post-prose').textContent.trim()).toBe('Second paragraph.');
});

it('renders site Markdown extensions, figure captions and blog-relative URLs', () => {
  const post = preview([
    '==Important==\n**Bold** and _italic_. Visit example.org',
    '> [!TIP] Read first\n> Useful tip.',
    '![A painting](https://assets.chrismcleod.dev/paint.jpeg "My *caption*")',
    '[Earlier post](../earlier/)',
  ].join('\n\n'));
  expect(post.querySelector('mark').textContent).toBe('Important');
  expect(post.querySelector('br + strong').textContent).toBe('Bold');
  expect(post.querySelector('em').textContent).toBe('italic');
  expect(post.querySelector('.post-prose a').href).toBe('http://example.org/');
  expect(post.querySelector('.markdown-alert-tip .markdown-alert-title').textContent).toBe('Read first');
  expect(post.querySelector('figure img').alt).toBe('A painting');
  expect(post.querySelector('figcaption em').textContent).toBe('caption');
  const link = post.querySelector('a[href="https://chrismcleod.dev/blog/earlier/"]');
  expect(link.target).toBe('_blank');
  expect(link.rel).toContain('noopener');
});

it('highlights recognised code fences and escapes unknown languages', () => {
  const post = preview('```js\nconst x = 1;\n```\n\n```unknown\n<img src=x onerror=evil()>\n```');
  expect(post.querySelector('.hljs-keyword').textContent).toBe('const');
  expect(post.querySelectorAll('pre code')[1].textContent.trim()).toBe('<img src=x onerror=evil()>');
  expect(post.querySelector('img')).toBeNull();
});

it('keeps draft metadata, inline HTML, alert titles and unsafe URLs inert', () => {
  const hostile = '<img src=x onerror="alert(1)">';
  const post = preview([
    hostile,
    '> [!NOTE] ' + hostile + '\n> text',
    '[unsafe](javascript:alert(1))',
    '[alternate](file:///etc/hosts)',
    '![data](data:image/png;base64,eA==)',
    '<script>alert(1)</script>',
  ].join('\n\n'), { title: hostile, tags: [hostile] });
  expect(post.querySelector('h1').textContent).toBe(hostile);
  expect(post.querySelector('.markdown-alert-title').textContent).toBe(hostile);
  expect(post.querySelector('script, [onerror], img[src]')).toBeNull();
  for (const link of post.querySelectorAll('a[href]')) expect(link.protocol).toMatch(/^https?:$/);
});
