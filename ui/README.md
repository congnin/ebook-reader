# Reader frontend boundaries (Phase 2A)
- `pdf.html`: static semantic markup and the tiny early scroll-restoration bootstrap. Public route and DOM IDs unchanged.
- `reader.css`: extracted original CSS in the original cascade order, including mobile toolbar spacing. No visual redesign.
- `reader-app.mjs`: composition root and existing workflows. Owns initialization, mutable reader state, event wiring and anchor-preserving navigation; imports existing data modules.
- `ui/reader-chrome.mjs`: render-only toolbar, theme, title, PDF settings and article viewport presentation; no storage, networking or global listeners.
- `data/article-validation.mjs`: extracted article index/content validation and photo/URL policy, no schema changes.
- `data/reader-layout-fixture.mjs`: real stylesheet loader for isolated browser layout tests. Test servers serve external assets; test-only instrumentation is appended to the served app copy, never production.

Phase 2B: `ui/article-editor.mjs` owns the Tiptap instance, formatting, local draft photo URLs, clipboard and trim/undo. It exposes a small editor API and receives busy/status/error/draft-change callbacks. `data/article-editor-blocks.mjs` is a pure serializer tested independently (no DOM or persistence). The composition root still owns URL loading, saving, dedupe, sync and navigation.

Next: extract PDF and article reader controllers in small tested steps, then reduce cross-screen state coupling. Do not rename existing DOM IDs, storage keys, note anchors or persisted schemas during refactoring. Run `node data/run-regression.mjs` and the complete Reading Space regression workflow for each change.
