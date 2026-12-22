import { html, render } from '../lib/html/html.js';

// Load CodeMirror and the site's renderer only for the writing workspace.
export const PostsPage = {
  async render(container) {
    const owner = new AbortController();
    this._owner = owner;
    render(container, html`<p class="loading-container" role="status">Opening editor…</p>`);
    try {
      const { openEditor } = await import('../components/editor/Editor.js');
      if (!owner.signal.aborted) openEditor(container, owner.signal);
    } catch (error) {
      console.error(error);
      if (owner.signal.aborted) return;
      this.destroy();
      render(container, html`<p role="alert">Couldn’t open the editor. Reload the page to try again.</p>`);
    }
  },

  destroy() {
    this._owner?.abort();
  },
};
