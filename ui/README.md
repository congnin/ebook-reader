# Reader frontend boundaries (Phase 2A)
- `pdf.html`: static semantic markup and the tiny early scroll-restoration bootstrap. Public route and DOM IDs unchanged.
- `reader.css`: extracted original CSS in the original cascade order, including mobile toolbar spacing. No visual redesign.
- `reader-app.mjs`: composition root and existing workflows. Owns initialization, mutable reader state, event wiring and anchor-preserving navigation; imports existing data modules.
- `ui/reader-chrome.mjs`: render-only toolbar, theme, title, PDF settings and article viewport presentation; no storage, networking or global listeners.
- `data/article-validation.mjs`: extracted article index/content validation and photo/URL policy, no schema changes.
- `data/reader-layout-fixture.mjs`: real stylesheet loader for isolated browser layout tests. Test servers serve external assets; test-only instrumentation is appended to the served app copy, never production.

Phase 2B: `ui/article-editor.mjs` owns the Tiptap instance, formatting, local draft photo URLs, clipboard and trim/undo. It exposes a small editor API and receives busy/status/error/draft-change callbacks. `data/article-editor-blocks.mjs` is a pure serializer tested independently (no DOM or persistence). The composition root still owns URL loading, saving, dedupe, sync and navigation.

Phase 2C: `ui/pdf-reader.mjs` owns PDF canvas/text rendering, virtual scroll slots, render coalescing, scroll anchors and page-cache lifecycle. It receives live state accessors and callbacks for progress, highlights and navigation. The app retains shared reading state, PDF document lifecycle, gestures, reflow and note flows. No raw virtual-page collections exposed.

Phase 2D: `ui/article-reader.mjs` owns article content rendering, bilingual display, images and object URL lifecycle, rich formatting, reading anchors, display preferences and progress debounce. The app keeps article catalog, active article, navigation, note annotations, persistence and translation queue; callbacks retain existing data workflows. No image request or progress timer state exposed.

Phase 2E: `ui/vocabulary.mjs` owns vocabulary rendering, filters, selection, group expansion, PDF bookmark cache, review-status cache, pronunciation, focus marker and delete/undo orchestration. `data/vocabulary-model.mjs` owns pure grouping, filtering, tracker validation and reversible note/queue transformations. The app retains authoritative notes/inbox, atomic persistence and cross-reader navigation.

Phase 2F: `data/app-state.mjs` owns shared session fields, immutable preference snapshots and live committed learning references (notes, inbox, history, cloud). The three controllers receive narrow live state views rather than ad hoc getters in the app. Explicit session/preference updates validate patches. Learning data is published only after the existing serialized metadata transaction succeeds. Credentials, native PDF handle, controller-local state and DOM effects stay outside the store. No new persistence or automatic UI observer loop.

Next: reduce remaining cross-controller coupling in small tested steps. Do not rename existing DOM IDs, storage keys, note anchors or persisted schemas during refactoring. Run `node data/run-regression.mjs` and the complete Reading Space regression workflow for each change.
