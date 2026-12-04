import type { TableBlock, TableCellData } from "./blocks";

/** Where a cell sits once spans are resolved. */
export interface TableGridCell {
  cell: TableCellData;
  /** Index in `block.rows`. */
  rowIndex: number;
  /** Index in `row.cells`. */
  cellIndex: number;
  /** Grid row of the cell's top edge. */
  row: number;
  /** Grid column of the cell's left edge. */
  col: number;
  /** Rows the cell covers, after clamping. */
  rowspan: number;
  /** Columns the cell covers, after clamping. */
  colspan: number;
}

export interface TableGrid {
  /** `rows.length`. */
  rowCount: number;
  /** The widest row once spans are placed. */
  columnCount: number;
  /** slots[row][col] is the cell covering that slot, or null for a hole. */
  slots: (TableGridCell | null)[][];
  /** Every listed cell, in reading order: by `row`, then by `col`. */
  cells: TableGridCell[];
}

/**
 * The widest grid this builds. Capping each colspan alone does not bound the
 * area: 1000 cells of colspan 1000 would make a million columns, and the null
 * fill would then allocate `rowCount × 1e6` slots and run out of memory. With
 * the width capped, the grid holds at most `rowCount × 1000` slots. 1000 also
 * matches the widest colspan the HTML table model honors.
 */
const MAX_COLUMNS = 1000;

/** A span that is not a positive integer counts as 1. */
function normalizeSpan(value: unknown): number {
  return typeof value === "number" && Number.isInteger(value) && value > 0
    ? value
    : 1;
}

/**
 * Resolves the HTML-style rows of a table into a rectangular grid.
 *
 * Stored JSON can be ragged or have overlapping or oversized spans, so this
 * never throws. A span that is not a positive integer counts as 1. A rowspan
 * past the last row is clamped. A colspan that would overlap a slot already
 * taken stops at that slot. A row shorter than the widest row leaves holes
 * (null). Every caller (editor, renderer, import-html) reads spans through
 * here, so they all agree.
 *
 * The grid is at most 1000 columns wide (`MAX_COLUMNS`), which bounds memory
 * at `rowCount × 1000` slots whatever the stored spans say. A colspan that
 * would reach past column 1000 is cut to end there. A cell whose start column
 * would be at or past 1000 still appears in `cells`, with `col` 1000 and
 * `colspan` 0: it covers no slot and no slot points to it.
 *
 * Placement follows the HTML table model: each cell takes the first free
 * column of its row at or after the previous cell, then claims
 * `rowspan × colspan` slots. No listed cell is dropped: when the slots of its
 * row are all taken up to the widest row so far, the cell goes in the next
 * free column past it and widens the grid, up to the 1000-column bound.
 *
 * Every entry satisfies `col + colspan <= columnCount`, and `slots[r][c]` is
 * the entry for every slot the entry covers.
 *
 * Runs in time linear in the number of listed cells plus allocated slots.
 */
export function buildTableGrid(block: Pick<TableBlock, "rows">): TableGrid {
  const rows = block.rows;
  const rowCount = rows.length;
  // Rows grow as cells claim slots; unclaimed indexes stay undefined until
  // they are filled with null below.
  const slots: (TableGridCell | null)[][] = Array.from(
    { length: rowCount },
    () => [],
  );
  const cells: TableGridCell[] = [];
  let columnCount = 0;

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
    const rowSlots = slots[rowIndex];
    const rowCells = rows[rowIndex].cells;
    let col = 0;
    for (let cellIndex = 0; cellIndex < rowCells.length; cellIndex++) {
      const cell = rowCells[cellIndex];
      while (col < MAX_COLUMNS && rowSlots[col]) col++;

      const rowspan = Math.min(
        normalizeSpan(cell.rowspan),
        rowCount - rowIndex,
      );
      // Past the width bound the cell gets no slots (colspan 0). Reaching
      // col 1000 means slots 0..999 of this row are taken, so columnCount is
      // already 1000 and `col + colspan <= columnCount` still holds.
      const wanted = Math.min(normalizeSpan(cell.colspan), MAX_COLUMNS - col);
      // Checking the top row is enough: a cell from an earlier row that covers
      // a slot below would cover the same column in this row too.
      let colspan = Math.min(1, wanted);
      while (colspan < wanted && !rowSlots[col + colspan]) colspan++;

      const entry: TableGridCell = {
        cell,
        rowIndex,
        cellIndex,
        row: rowIndex,
        col,
        rowspan,
        colspan,
      };
      for (let r = rowIndex; r < rowIndex + rowspan; r++) {
        const target = slots[r];
        for (let c = col; c < col + colspan; c++) target[c] = entry;
      }
      cells.push(entry);
      col += colspan;
      if (col > columnCount) columnCount = col;
    }
  }

  for (const rowSlots of slots) {
    for (let c = 0; c < columnCount; c++) rowSlots[c] ??= null;
  }

  return { rowCount, columnCount, slots, cells };
}

/**
 * The smallest rectangle that holds both slots and every span it touches.
 *
 * `from` and `to` are grid coordinates in either order. The rectangle grows
 * until no cell it touches reaches past its edges, so a merged cell pulled in
 * by the selection can pull in further merged cells. Bounds are inclusive.
 */
export function expandTableSelection(
  grid: TableGrid,
  from: { row: number; col: number },
  to: { row: number; col: number },
): { top: number; left: number; bottom: number; right: number } {
  let top = Math.min(from.row, to.row);
  let bottom = Math.max(from.row, to.row);
  let left = Math.min(from.col, to.col);
  let right = Math.max(from.col, to.col);

  const include = (entry: TableGridCell | null | undefined): boolean => {
    if (!entry) return false;
    const entryBottom = entry.row + entry.rowspan - 1;
    const entryRight = entry.col + entry.colspan - 1;
    if (
      entry.row >= top &&
      entry.col >= left &&
      entryBottom <= bottom &&
      entryRight <= right
    ) {
      return false;
    }
    top = Math.min(top, entry.row);
    left = Math.min(left, entry.col);
    bottom = Math.max(bottom, entryBottom);
    right = Math.max(right, entryRight);
    return true;
  };

  // A cell that crosses the rectangle's edge covers one of its border slots,
  // so each pass reads only the border.
  let grew = true;
  while (grew) {
    grew = false;
    for (let c = left; c <= right; c++) {
      if (include(grid.slots[top]?.[c])) grew = true;
      if (include(grid.slots[bottom]?.[c])) grew = true;
    }
    for (let r = top; r <= bottom; r++) {
      if (include(grid.slots[r]?.[left])) grew = true;
      if (include(grid.slots[r]?.[right])) grew = true;
    }
  }

  return { top, left, bottom, right };
}
