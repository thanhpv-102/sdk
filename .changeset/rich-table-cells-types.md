---
"@templatical/types": minor
"@templatical/template-tools": minor
"@templatical/ai-kit": minor
---

Breaking changes:

- `createTableBlock()` without `rows` now returns `cellFormat: "html"`. Callers that write plain text into the default rows should write `<p>…</p>` HTML, pass their own `rows` (which keeps them plain text), or delete `cellFormat`.

Table cells gain optional `colspan` and `rowspan`, and table blocks gain optional `cellFormat: "html"`. The template schema accepts a span only as an integer of at least 1. Existing templates stay valid.

- `@templatical/types` adds `buildTableGrid`, which resolves a table's rows and spans into a grid of slots without throwing on bad stored spans, and `expandTableSelection`, which grows a cell selection to cover every merged cell it touches.
- `createTableBlock` sets `cellFormat: "html"` on the rows it creates; rows passed in by the caller keep the caller's format. `@templatical/types` adds `plainTextToRichText`, which escapes plain text into a paragraph, and `convertLegacyTableCells`, which converts a plain-text table's cells and their locale overrides to rich text, keeping each translation's up-to-date or stale status.
- Translations can't change a cell's `colspan` or `rowspan` or a table's `cellFormat`: `isStructuralLocalePath` treats those paths, and whole-cell replacements that change a span, as structural. `localeStrings` extracts the cells of a `cellFormat: "html"` table as HTML for translation; legacy plain-text cells stay text.
