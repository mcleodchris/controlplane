// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { render } from '../lib/html/html.js';
import { WebmentionsPage } from './WebmentionsPage.js';

function renderCard(mention) {
  const el = document.createElement('div');
  render(el, WebmentionsPage._renderMentionCard(mention));
  return el;
}

describe('WebmentionsPage mention card', () => {
  it('links to the original post alongside the author and target', () => {
    const authorUrl = 'https://social.example/alex';
    const postUrl = 'https://social.example/alex/post?view=thread#reply';
    const targetUrl = 'https://example.com/post';
    const el = renderCard({
      source: 'https://bridge.example/mention/123',
      data: { url: postUrl, author: { name: 'Alex', url: authorUrl } },
      target: targetUrl,
    });

    const links = [...el.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([authorUrl, targetUrl, postUrl]);
    expect(links[2].textContent.trim()).toBe('View source');
  });

  it.each([undefined, 'javascript:alert(1)'])('uses the source when the post URL is %s', (url) => {
    const source = 'http://blog.example/mention';
    const el = renderCard({ source, data: { url }, target: 'https://example.com/post' });

    expect(el.querySelector(`a[href="${source}"]`)?.textContent.trim()).toBe('View source');
  });

  it.each([undefined, '/relative/path'])('omits the source link when the source is %s', (source) => {
    const target = 'https://example.com/post';
    const el = renderCard({ source, target });

    expect([...el.querySelectorAll('a')].map((link) => link.getAttribute('href'))).toEqual([target]);
  });

  it('shows a styled Anonymous label when the author has no name', () => {
    const el = renderCard({ data: { author: {} }, activity: { type: 'like' }, target: 'https://example.com/post' });

    const label = [...el.querySelectorAll('span')].find((s) => s.textContent === 'Anonymous');
    expect(label).toBeTruthy();
    expect(el.textContent).not.toContain('<span');
  });

  it('keeps hostile author data inert', () => {
    const el = renderCard({
      data: {
        author: { name: '<b>Eve</b>', photo: 'x" onerror="alert(1)', url: 'javascript:alert(1)' },
        content: 'hi <script>alert(1)</script>',
      },
      activity: { type: 'reply' },
      target: 'https://example.com/post',
    });

    expect(el.querySelector('img').getAttribute('onerror')).toBeNull();
    expect(el.querySelector('a').getAttribute('href')).toBe('#');
    expect(el.querySelector('a').textContent.trim()).toBe('<b>Eve</b>');
    expect(el.querySelector('script')).toBeNull();
  });
});
