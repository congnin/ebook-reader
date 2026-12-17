# English Ebook Reader 📖

A free, privacy-first EPUB reader for learning English. Static HTML + [epub.js](https://github.com/futurepress/epub.js), hosted on Cloudflare Pages.

## MVP v0.1
- Open local EPUB files (not uploaded to any server).
- Read on mobile or desktop; change font size and page.
- Select text to write a contextual note. Highlight and tap saved passages.
- Restore last EPUB and reading position using browser storage.
- Export/import notes as JSON for backup.

## Run locally
Serve this directory using a static HTTP server (opening file:// directly may not work):
```sh
python3 -m http.server 8000
```
Visit http://localhost:8000.

## Deploy for free with Cloudflare Pages
Connect this **private** GitHub repository in Cloudflare > Workers & Pages > Create > Pages > Connect to Git.
- Framework preset: **None**
- Build command: leave blank
- Build output directory: `/`
Deploy and open the generated `*.pages.dev` URL.

## Privacy and limitations
- Keep copyrighted EPUB files **out of the repository**.
- The public website hosts only application code. EPUB files and notes remain in the current browser's IndexedDB/localStorage; they are **not synced across devices**.
- Clearing browser data may delete notes and books. Export notes regularly.
- The application currently highlights **exact passages previously selected**, not every occurrence of a learned word across the entire book. Automatic expression matching and GitHub second-brain sync are future milestones.
- Third-party JS libraries are loaded from a CDN; internet is needed for first load.
- No AI API or GitHub token is embedded in the app.

## Next
1. Test with an EPUB on Android.
2. Improve contextual vocabulary matching and note UI.
3. Add secure optional sync to private `second-brain` (never hardcode access tokens).
