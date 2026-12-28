# Controlplane

A modern, single-page web application for managing content through the Mage API. Built with vanilla JavaScript, Web Components patterns, and Vite.

## Features

- **Hobby Tracking** - Full CRUD for hobby/miniature painting projects
- **Photo Management** - Upload photos, browse gallery, create photo posts with AI-generated descriptions
- **Blog posts** - Write in Markdown, manage local drafts and preview posts with the blog’s typography
- **Note Publishing** - Quick note creation via Micropub
- **Bookmarks** - Publish a URL with a title, optional Markdown comment and tags
- **Site builds** - Follow GitHub Actions deployments for the blog and photos on the dashboard
- **Responsive Design** - Mobile-first, works on desktop and iOS/iPadOS Safari
- **Dark/Light Mode** - Automatic based on system preference

### Checking site builds

Open **Dashboard → Site builds** to see the latest deployment for each site. While a build is queued or running, the previous result stays visible. Select a build number to open its run on GitHub. **Unavailable** means Mage couldn't check that site.

The dashboard checks every 30 seconds, or every 15 seconds during a build. Checks pause when the tab is hidden or you leave the dashboard. **Refresh** asks Mage for the latest available results. The card shows the next check time when Mage needs to wait longer.

Deploy Mage with `GET /builds` first. It uses the publishing repositories and GitHub token already configured on Mage. Public repositories can also be checked without a valid token, with a 150-second cache.

### Browsing photos

The gallery and the post editor’s image picker load up to 48 photos at a time. Choose **Load more photos** for the next page. In the picker, search by file name, date or alt text across all uploads. Loading another page keeps your selection and any edits to its alt text.

Older versions of Mage return the full library in one response. The picker searches that list locally.

### Adding a bookmark

Open **Bookmarks** in the menu or **Add Bookmark** on the dashboard. Paste the full HTTP or HTTPS URL and Mage will request the page to suggest a title. You can edit the suggestion or type your own title straight away. A late response won’t overwrite your edits. If the page is private or has no title, enter one manually.

The preview below the title shows the address of the new page on your site. You can add a Markdown comment, comma-separated tags and a local publication date. The date defaults to now and does not schedule publication.

Choose **Publish Bookmark** to create the Markdown file immediately. **View bookmark** opens the page once the site build finishes. If the title would reuse an existing page URL, edit the title and try again. Changing the date alone leaves the URL unchanged.

Deploy the updated Mage API first. It uses the blog repository (`BLOG_REPO` or `MICROPUB_REPO`) and `BLOG_BRANCH`, which defaults to `develop`. Bookmarks go in `src/bookmarks`.

### Writing a blog post

Open **Posts** or **Write Post** on the dashboard. Write in iA Writer Duo, use **Split** for a live preview, or use **Preview** to read the post on its own. The editor loads CodeMirror on demand. Preview uses a local adaptation of the blog’s design and Markdown extensions, with raw HTML and Eleventy templates left inert.

Drafts autosave in this browser’s local storage, including across sign-outs. The most recently edited draft reopens automatically. Use **Drafts** to find or delete a post and **Download Markdown** to keep a copy with YAML front matter. Clearing site data removes drafts. Separate browsers and the iOS Home Screen app have separate libraries.

If two tabs edit the same draft, both versions stay in **Drafts**. Each save needs temporary space for the new version before it replaces the old one. If storage fills up, open **Drafts** and delete another post to retry the save, or download your work before leaving. If your session expires during description generation, the editor saves the open form with your draft. **Cancel** discards unsubmitted changes.

Use the image button to pick an existing Mage upload, add alt text and optionally a caption. Captioned images get their own paragraph. With the cursor in the body, press **Cmd-K** to search the blog or paste a web URL. Select text first to keep it as the label. Otherwise a matching post supplies its title. Use the arrow keys and Return to choose a result.

**Generate with AI** appears next to **Alt text** in the image picker and **Description** in both Post details and the publish review. You can edit a suggestion or choose **Undo** to restore your previous text. Generation never publishes a post.

Generation is opt-in. For alt text, Mage sends the selected image to its configured AI provider. For a post description, Controlplane sends the current title and Markdown to Mage. Mage passes up to 512 title characters and 32,000 body characters to the provider, using the opening and ending for longer posts. Both features use Mage’s existing OpenAI configuration. Keep the API key on Mage.

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Insert link | Cmd-K | Ctrl-K |
| Bold or italic | Cmd-B / Cmd-I | Ctrl-B / Ctrl-I |
| Heading level | Cmd-Option-1 to 6 | Ctrl-Alt-1 to 6 |
| Save draft | Cmd-S | Ctrl-S |
| Focus mode | Cmd-Shift-F | Ctrl-Shift-F |
| Leave focus mode | Esc | Esc |

Use **Post details** to change the title, comma-separated tags, optional description or date. The post ID is automatic. The title determines the URL. The date defaults to publication time and a custom date is metadata only. **Publish** opens a review step. **Publish post** sends the post to Mage, which creates the Markdown file immediately. Controlplane removes the submitted draft once Mage confirms the URL.

Deploy the updated Mage API before publishing from Controlplane. Configure Mage’s GitHub owner and token and set `BLOG_REPO=next.chrismcleod.dev` or use its existing `MICROPUB_REPO` if it points to the blog. The defaults are `develop` and `src/posts`. Link search uses Mage’s cached copy of the public [post archive](https://chrismcleod.dev/archive/posts.json) and falls back to the paginated blog on the earlier design.

### iOS Home Screen

Open the page you want to launch (for example, `/hobbies`) in Safari, then use **Share → Add to Home Screen**. The web app manifest requests standalone mode and sets the navigation scope to `/`, covering all features. It deliberately omits `start_url` so the saved page remains the launch URL.

Sign in again inside the Home Screen app: iOS keeps its storage separate from Safari and does not copy the token from Safari's localStorage or sessionStorage. Select **Remember me on this device** inside the app to save the token across app sessions. Without it, the token is stored for the current session and you may need to sign in again when iOS ends that session. Removing and re-adding the app can also require signing in again. See [WebKit's explanation of Home Screen storage](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/).

After deploying a change to installation metadata, if an existing shortcut still opens internal links in a separate view, remove it and add the desired page again. Verify the burger menu and navigation on the device; automated DOM tests cannot reproduce iOS Home Screen webviews.

## Tech Stack

- **Frontend**: Vanilla JavaScript (ES6+), no framework
- **Build Tool**: Vite 7.x
- **Styling**: CSS Custom Properties, CSS Grid/Flexbox
- **State**: Custom reactive store using Proxy API
- **Routing**: Custom client-side router
- **Production**: nginx:alpine in Docker

## Quick Start

### Prerequisites

- Node.js 20+
- npm 9+
- Access to a Mage API instance

### Development

```bash
# Clone the repository
git clone <repo-url>
cd controlplane

# Install dependencies
npm install

# Create environment file
cp .env.example .env

# Edit .env with your API URL
# VITE_API_BASE_URL=http://localhost:3000

# Start development server
npm run dev
```

The dev server runs at `http://localhost:5173` with hot module replacement.

### Production Build

```bash
# Build for production
npm run build

# Preview production build locally
npm run preview
```

Output is in the `dist/` directory.

## Docker Deployment

### Build Image

```bash
docker build -t controlplane:latest .
```

### Run Container

```bash
docker run -d \
  --name controlplane \
  -p 8080:80 \
  -e API_BASE_URL=https://api.example.com \
  -e APP_NAME="My Controlplane" \
  controlplane:latest
```

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `API_BASE_URL` | Yes | `http://localhost:3000` | Mage API base URL |
| `APP_NAME` | No | `Controlplane` | Display name in header |

### Docker Compose Example

```yaml
services:
  controlplane:
    build: .
    ports:
      - "8080:80"
    environment:
      - API_BASE_URL=http://mage-api:3000
      - APP_NAME=Mage Controlplane
    depends_on:
      - mage-api
```

## Project Structure

```
controlplane/
├── src/
│   ├── assets/styles/      # CSS files
│   ├── components/         # Reusable UI components
│   │   ├── common/         # Shared components (Toast, Header, Nav)
│   │   ├── editor/         # Blog workspace, dialogs and draft library
│   │   ├── hobby/          # Hobby-specific components
│   │   ├── photos/         # Photo-specific components
│   │   └── notes/          # Note-specific components
│   ├── lib/
│   │   ├── api/            # API client modules
│   │   ├── editor/         # Markdown, preview, post fields and draft storage
│   │   ├── state/          # State management
│   │   ├── router/         # Client-side routing
│   │   └── utils/          # Utility functions
│   ├── pages/              # Page components
│   ├── index.html          # Entry HTML
│   └── main.js             # Application bootstrap
├── public/                 # Static assets
├── nginx/                  # nginx configuration
├── scripts/                # Build/deploy scripts
├── Dockerfile
└── vite.config.js
```

## Authentication

The app uses Bearer token authentication. On first visit:

1. User is redirected to login page
2. Enter the API token (supports password managers)
3. Token is validated against `GET /authcheck`
4. On success, token is stored in sessionStorage (or localStorage with "Remember me")

## API Endpoints Used

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/authcheck` | GET | Validate auth token |
| `/hobby` | GET, POST | List/create hobbies |
| `/hobby/:id` | PUT, DELETE | Update/delete hobby |
| `/images/list?limit=48&offset=0` | GET | List photos, optionally filtered by `q`. Use `nextOffset` for the next page until it is null. |
| `/images/image/:index` | GET | Get image details |
| `/micropub/media` | POST | Upload image |
| `/micropub/bookmark-title` | POST | Suggest a page title when pasting a bookmark URL |
| `/micropub` | POST | Create a bookmark or note |
| `/posts` | GET | List published blog posts for link search |
| `/builds` | GET | Check active and last completed blog and photos deployments |
| `/publish` | POST | Publish a blog post or photo |
| `/openai/generate-alt-text` | POST | Suggest alt text for an image |
| `/openai/generate-post-description` | POST | Suggest a post description from its title and Markdown |

## Browser Support

- Chrome/Edge (latest)
- Firefox (latest)
- Safari 15+ (macOS, iOS, iPadOS)

## Development Notes

### Adding a New Page

1. Create page component in `src/pages/NewPage.js`
2. Add route in `src/main.js`
3. Add nav item in `src/components/common/AppNav.js`

### Adding a New API Endpoint

1. Create module in `src/lib/api/newFeature.js`
2. Use `apiClient` from `./client.js` for requests
3. Import and use in page components

### CSS Architecture

- `reset.css` - Browser normalization
- `variables.css` - CSS custom properties (colors, spacing, etc.)
- `components.css` - Reusable component styles (.btn, .card, .form-*)
- `main.css` - Layout and page styles

## License

ISC. The bundled fonts have their own [licenses](public/licenses).
