import { publishApi } from '../../lib/api/publish.js';
import { html, render } from '../../lib/html/html.js';
import { formatRelativeTime } from '../../lib/utils/dateFormat.js';

const labels = {
  in_progress: 'Running', queued: 'Queued', pending: 'Pending', requested: 'Requested',
  waiting: 'Waiting', success: 'Passed', failure: 'Failed', timed_out: 'Timed out',
  cancelled: 'Cancelled', skipped: 'Skipped', neutral: 'Neutral', stale: 'Stale',
  action_required: 'Action required', startup_failure: 'Failed to start',
};

function runLink(site, run, label = 'Build') {
  return html`
    <a href="${run.url}" target="_blank" rel="noopener noreferrer"
       aria-label="Open ${site} build #${run.number} on GitHub">
      ${label} #${run.number}
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M7 17 17 7M7 7h10v10"/>
      </svg>
    </a>
  `;
}

function siteView(name, site) {
  const { current, latest } = site ?? {};
  const run = current ?? latest;
  const label = run ? labels[run.status] || 'Unknown' : site ? 'No builds yet' : 'Unavailable';
  return html`
    <div class="site-build">
      <div class="site-build-heading">
        <h3>${name}</h3>
        <span class="build-state" data-state="${run?.status}">${label}</span>
      </div>
      ${run && html`
        <div class="build-detail">
          ${runLink(name, run)}
          <time datetime="${run.updatedAt}" title="${new Date(run.updatedAt).toLocaleString()}" aria-live="off"></time>
        </div>
      `}
      ${current && latest && html`
        <div class="build-detail">
          ${runLink(name, latest, 'Previous build')}
          <span>${labels[latest.status] || 'Unknown'}</span>
        </div>
      `}
    </div>
  `;
}

export function showBuilds(container) {
  render(container, html`
    <div class="card-header">
      <h2 class="card-title" id="site-builds-title">Site builds</h2>
      <button type="button" class="btn btn-ghost btn-sm" aria-label="Refresh site builds">
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 12a9 9 0 0 1 15.4-6.4L21 8m0-6v6h-6m6 4a9 9 0 0 1-15.4 6.4L3 16m0 6v-6h6"/>
        </svg>
        Refresh
      </button>
    </div>
    <div role="status" class="card-body">Checking builds…</div>
    <p class="build-next-check" hidden></p>
  `);
  const button = container.querySelector('button');
  const results = container.querySelector('[role="status"]');
  const nextCheck = container.querySelector('.build-next-check');
  const controller = new AbortController();
  const { signal } = controller;
  let timer;
  let previous;

  async function refresh() {
    clearTimeout(timer);
    if (signal.aborted || document.hidden || button.disabled) return;
    button.disabled = true;
    const builds = await publishApi.getBuilds(signal).catch(() => null);
    if (signal.aborted) return;
    button.disabled = false;

    const view = html`${siteView('Blog', builds?.blog)}${siteView('Photos', builds?.photos)}`;
    // Leave focused links and the live region alone when nothing has changed.
    if (String(view) !== previous) {
      render(results, view);
      previous = String(view);
    }
    for (const time of results.querySelectorAll('time')) {
      const age = formatRelativeTime(time.dateTime);
      if (time.textContent !== age) time.textContent = age;
    }
    const active = builds?.blog?.current || builds?.photos?.current;
    const delay = Math.max(active ? 15 : 30, builds?.refreshAfterSeconds || 0) * 1000;
    nextCheck.hidden = delay <= 30_000;
    if (!nextCheck.hidden) {
      nextCheck.textContent = `Next check at ${new Date(Date.now() + delay).toLocaleTimeString()}`;
    }
    if (!document.hidden) timer = setTimeout(refresh, delay);
  }

  button.addEventListener('click', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    clearTimeout(timer);
    controller.abort();
    document.removeEventListener('visibilitychange', refresh);
    button.removeEventListener('click', refresh);
  };
}
