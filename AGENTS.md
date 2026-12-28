# Controlplane

This Vite dashboard uses vanilla JavaScript to manage posts, photos and hobby entries through Mage. Register routes in `src/main.js` and navigation in `src/components/common/AppNav.js`. Follow `src/pages/PostsPage.js` for `render(container)` and `destroy()`. Release subscriptions and event handlers when leaving a page. Reuse `src/lib/state/store.js` and `src/lib/api/client.js` for shared state and authenticated requests.

## Rendering

Follow `docs/adr/0001-html-tagged-template-and-single-render.md`. Build views with the `html` tag from `src/lib/html/html.js`. Only `render` may set `innerHTML`. Interpolate text or quoted values, keep nested views in text positions and bind events in JavaScript. Keep raw HTML and Eleventy templates inert in Markdown previews.

## Exercise the editor

- Match CI with Node 24 and `npm ci`. Run `npm run lint`, `npm test` and `npm run build`. Keep `dist/` and local environment files out of Git.
- Run `npm test -- src/lib/editor/drafts.test.js`. Preserve the write order in `src/lib/editor/drafts.js`. Write a fresh revision before removing the exact previous one. Two competing saves must retain both edits. A failed write must leave the old version readable and a retry must preserve its ID.
- For template changes run `FUZZ_SEED=1 FUZZ_ITERATIONS=20000 npm test -- html.fuzz` and repeat with other seeds. Record any failing seed.
- Use `npm run dev` on port 5173 with `VITE_API_BASE_URL` targeting a disposable API. Containers inject `API_BASE_URL` at runtime. In an isolated browser profile, edit a sample Post, check Split view and reload to verify autosave. Compare the same viewport and theme before and after. Test Home Screen navigation on iOS if affected.
