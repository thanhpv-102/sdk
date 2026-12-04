---
"@templatical/editor": minor
---

Add rich-text table cells to the editor:

- The sidebar's row and column counters are removed. Rows and columns are now edited on the canvas through the **TableEditorBar**, a floating toolbar above the selected cells: insert a row above or below, insert a column left or right, merge and split cells, and delete the selected rows or columns. Merge, split and delete are disabled when the selection doesn't allow them.
- The first click on a table selects the block and the clicked cell. Shift+click or a drag extends the selection to a rectangle that covers every merged cell it touches. A second click on the selected cell edits it.
- A cell is edited with the same rich-text toolbar as a paragraph: bold, italic, links, merge tags, logic tags, colors and fonts. Enter starts a new paragraph in the cell, Shift+Enter a line break, Tab and Shift+Tab move to the next or previous cell, and Esc returns to cell selection. With a cell selected, Enter edits it and Esc clears the selection. A click outside the table leaves it.
- Backspace and Delete with cells selected no longer delete the whole table block.
- Merged cells show their column and row spans on the canvas. Inserting through a merged cell widens it, deleting a row or column shrinks the spans that cross it and keeps their content, and a merge appends the other cells' content to the top-left cell.
- A plain-text table from an earlier version shows as before and converts to rich-text cells, with its translations, the first time it is edited in the default language. Undo reverts the conversion as its own step.
- Merge tags typed as raw tokens in rich-text table cells, for example from an import or AI output, become merge-tag chips when the template loads. Translations of those cells that were up to date keep their status.
- In a translated language, the TableEditorBar is disabled with a tooltip saying to edit the table structure in the default language, and only cell text can be edited. A plain-text table's cells can't be edited there until it has been edited once in the default language; the cells say so in a tooltip.
- `ToolbarIconButton` accepts `disabled`.
- A table with no rows shows a button that inserts 3 × 3 empty rich-text cells. It is disabled on read-only surfaces and in a translated language.
- A table another collaborator holds can't have its cells selected or edited.

Templates whose tables have `cellFormat: "html"` must be rendered with `@templatical/renderer` at this version or later, wherever they are rendered; an older renderer escapes the cell HTML and the email shows literal tags.
