---
"@templatical/import-beefree": patch
---

Correct the source comment on table cell import: a Beefree table is created without `cellFormat`, so it stays a plain-text table whose cells the renderer escapes. Import behavior is unchanged.
