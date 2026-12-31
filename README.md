# My Reading Space

Local-first reading and contextual English learning. **[Open the current app](https://congnin.github.io/ebook-reader/pdf.html)** (GitHub Pages). The older `index.html` is a separate local EPUB prototype, not the unified reader; its data is not integrated.

## Current capabilities (2026-12-31)
- PDF Page/Scroll/continuous text Reader Mode, zoom/pan, outline, anchors, toolbar modes, remembered preferences and library.
- Articles: permitted original text/paste/URL import, adapted readings through explicit private requests, source-aware images, bilingual/paragraph translations.
- Contextual notes, Quick Add, Smart Recall, global Vocabulary, optional review status and Review & Read.
- Learning Library: Markdown lessons from a private catalog, local cache, Quick Review/Deep Learning where supplied by the lesson, explicit completion.
- IndexedDB active metadata repository, backup/restore, optional GitHub metadata sync with conflict handling, optional Cloudflare realtime hints and opt-in private PDF storage. No background assistant processing.

## Frontend architecture

```mermaid
flowchart TD
 H[pdf.html + reader.css] --> A[reader-app.mjs: composition root]
 A --> S[data/app-state.mjs]
 A --> N[ui/navigation.mjs]
 A --> P[ui/pdf-reader.mjs]
 A --> R[ui/article-reader.mjs]
 A --> E[ui/article-editor.mjs]
 A --> V[ui/vocabulary.mjs]
 A --> D[data repositories, learning and sync]
 S --> P
 S --> R
 S --> V
```

See [frontend boundaries](ui/README.md), [article workflow](data/ARTICLES_UX.md), [article feed](data/ARTICLE_FEED.md), [focused explanations](data/IMPROVE_READING.md), [realtime](data/REALTIME.md), [optional PDF cloud](data/PDF_CLOUD.md) and [backend setup](backend/README.md). Personal project documentation lives in the private second-brain repository.

## Develop and test
Serve this directory over HTTP (not file://):
```sh
python3 -m http.server 8000
# Open http://localhost:8000/pdf.html
node data/run-regression.mjs
```
Node 22+; the Reading Space regression workflow also runs deterministic integration tests and real Chromium mobile/desktop and simulated realtime-device tests. See [.github/workflows/reading-regression.yml](.github/workflows/reading-regression.yml). GitHub Pages deploys from main; backend has a separate workflow. Physical devices and live authenticated production connections require separate acceptance. Do not disable assertions to make a refactor pass.

## Data and privacy
Do not commit personal PDF/EPUB files, notes, tokens, or private content to the public app repository. PDF bytes stay local unless the user explicitly opts into private R2 upload; metadata sync requires a scoped private-repository credential. Keep recovery backups. Clearing browser data can remove unsynced content and local-only preferences/progress. The optional backend sends invalidation hints, not note payloads; optional R2 is a distinct storage feature. No AI key or automatic model call is required. Same-origin scripts can access browser storage; use trusted devices and rotate exposed secrets.

## Next
Finish physical-device acceptance, simplify UX and further isolate remaining library/note/sync workflows as needed. Do not change stored IDs, data schemas or learning history in a structural refactor.
