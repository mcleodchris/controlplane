/**
 * Controlplane - Main Application Entry Point
 */

import './assets/styles/main.css';
import { apiClient } from './lib/api/client.js';
import { store } from './lib/state/store.js';
import { router } from './lib/router/router.js';
import { auth } from './lib/utils/auth.js';
import { html, render } from './lib/html/html.js';

// Handle environment variables for development
if (window.ENV?.API_BASE_URL?.startsWith('$')) {
  window.ENV = {
    API_BASE_URL: import.meta.env?.VITE_API_BASE_URL || 'http://localhost:3000',
    APP_NAME: import.meta.env?.VITE_APP_NAME || 'Controlplane',
    WEBMENTION_TOKEN: import.meta.env?.VITE_WEBMENTION_TOKEN || '',
  };
}

// Import pages
import { LoginPage } from './pages/LoginPage.js';
import { HomePage } from './pages/HomePage.js';
import { HobbyPage } from './pages/HobbyPage.js';
import { PhotosPage } from './pages/PhotosPage.js';
import { PostsPage } from './pages/PostsPage.js';
import { NotesPage } from './pages/NotesPage.js';
import { BookmarksPage } from './pages/BookmarksPage.js';
import { WebmentionsPage } from './pages/WebmentionsPage.js';

// Import layout components
import { AppHeader } from './components/common/AppHeader.js';
import { AppNav } from './components/common/AppNav.js';

/**
 * Initialize the application
 */
async function init() {
  const app = document.getElementById('app');

  // Check if user is authenticated
  const isAuthenticated = await apiClient.checkAuth();
  store.setState({ auth: { isAuthenticated, token: auth.getToken() } });

  // Set up routes
  router.on('/', HomePage);
  router.on('/login', LoginPage);
  router.on('/hobbies', HobbyPage);
  router.on('/photos', PhotosPage);
  router.on('/notes', NotesPage);
  router.on('/bookmarks', BookmarksPage);
  router.on('/posts', PostsPage);
  router.on('/webmentions', WebmentionsPage);

  // Protected route middleware
  router.beforeEach((path) => {
    const publicRoutes = ['/login'];
    const { isAuthenticated } = store.getState().auth;

    if (!isAuthenticated && !publicRoutes.includes(path)) {
      return '/login';
    }

    if (isAuthenticated && path === '/login') {
      return '/';
    }

    return path;
  });

  // Subscribe to auth changes to re-render layout
  store.subscribe('auth', ({ isAuthenticated }) => {
    renderLayout(app);
    router.resetContainer(); // Clear cached container reference after layout change
    const landingPage = BookmarksPage.hasInterruptedDraft ? '/bookmarks' : '/';
    router.navigate(isAuthenticated ? landingPage : '/login');
  });

  // Render the app layout
  renderLayout(app);

  // Start the router
  router.start();
}

/**
 * Render the main application layout
 */
function renderLayout(container) {
  AppHeader.destroy();
  AppNav.destroy();
  const { isAuthenticated } = store.getState().auth;

  if (!isAuthenticated) {
    // Just render the page content for login
    render(container, html`<main id="page-content" class="app-content"></main>`);
  } else {
    render(container, html`
      <header class="app-header" id="app-header"></header>
      <div class="app-main">
        <nav class="app-sidebar" id="app-nav"></nav>
        <main id="page-content" class="app-content"></main>
      </div>
      <div id="toast-container"></div>
    `);

    // Render header and nav
    const header = document.getElementById('app-header');
    const nav = document.getElementById('app-nav');

    AppHeader.render(header);
    AppNav.render(nav);
  }
}

// Start the application
init().catch(console.error);
