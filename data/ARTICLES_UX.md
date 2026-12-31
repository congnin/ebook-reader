# Articles UX — simplified reader workflow

1. Library → Articles. Add article: choose link, news, topic, original text, or pasted text for preparation.
2. Request article / Get news saves a private request. The next-step card explains how to copy instructions and send them to an assistant of your choice. No automatic AI call.
3. Return to Articles; Refresh downloads ready readings. Auto sync can refresh while Library or the article catalog is visible, not while reading/editing. Realtime invalidations are generic and coalesced; periodic safety check uses the existing 90s / 5min thresholds and 15s evaluation. Without Auto sync, use Refresh. Authentication failure pauses automatic refresh until credential changes or successful manual refresh. Existing sync/cache validation and dedup unchanged.
4. Requests displays waiting/needs attention and ready (if a matching cached article exists). More options holds request ID, edit, retry, cancel and details. Settings & advanced contains Full refresh and connection settings. Original Reader defaults to local-only; optional explicit private sharing follows its separate save/sync policy.
5. A closed processed issue may disappear from Requests; its cached article is listed under Ready to read. No claims of processing progress from an open request.
6. Existing note anchors, IDs, article schemas, permissions and source contracts are unchanged. Auto refresh does not interrupt active reading. No AI API, paid service or scheduled AI work. Browser and real device verification remain separate.

## Current frontend (2026-12-31)
Simple Read opens permitted original content; see [focused reading](IMPROVE_READING.md). Article Editor and Article Reader are separate controllers; image fallback, captions, translation anchors and progress remain unchanged. Browser-history/back handling is in `ui/navigation.mjs`. See [boundaries](../ui/README.md).
