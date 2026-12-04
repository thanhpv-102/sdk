import {
  buildTableGrid,
  expandTableSelection,
  generateId,
  isBlankRichText,
  type TableCellData,
  type TableGrid,
  type TableRowData,
} from "@templatical/types";

/** A rectangle of grid slots. Bounds are inclusive grid coordinates. */
export interface CellRect {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** A cell at its grid origin, with resolved spans. */
interface PlacedCell {
  cell: TableCellData;
  row: number;
  col: number;
  rowspan: number;
  colspan: number;
}

/**
 * A table as a full tiling: every slot of the `rows.length × columnCount`
 * grid is covered by exactly one placed cell. `rows` holds the row objects,
 * whose `cells` are ignored and rebuilt by `toRows`.
 */
interface TableModel {
  rows: TableRowData[];
  columnCount: number;
  cells: PlacedCell[];
}

const EMPTY_CONTENT = "<p></p>";

function emptyCell(): TableCellData {
  return { id: generateId(), content: EMPTY_CONTENT };
}

/** Keeps only rows that are objects and gives each a `cells` array. */
function sanitizeRows(rows: TableRowData[]): TableRowData[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => typeof row === "object" && row !== null)
    .map((row) => ({
      ...row,
      cells: Array.isArray(row.cells)
        ? row.cells.filter((cell) => typeof cell === "object" && cell !== null)
        : [],
    }));
}

/**
 * Resolves rows into a full tiling. Cells placed past the 1000-column bound
 * (grid colspan 0) are dropped, and every hole gets a new empty cell.
 */
function toModel(rows: TableRowData[]): TableModel {
  const safeRows = sanitizeRows(rows);
  const grid = buildTableGrid({ rows: safeRows });
  const cells: PlacedCell[] = grid.cells
    .filter((entry) => entry.colspan > 0)
    .map((entry) => ({
      cell: entry.cell,
      row: entry.row,
      col: entry.col,
      rowspan: entry.rowspan,
      colspan: entry.colspan,
    }));
  for (let r = 0; r < grid.rowCount; r++) {
    for (let c = 0; c < grid.columnCount; c++) {
      if (!grid.slots[r][c]) {
        cells.push({
          cell: emptyCell(),
          row: r,
          col: c,
          rowspan: 1,
          colspan: 1,
        });
      }
    }
  }
  return { rows: safeRows, columnCount: grid.columnCount, cells };
}

/** Writes a cell with its spans, omitting a span key that would equal 1. */
function writeCell(placed: PlacedCell): TableCellData {
  const { colspan: _colspan, rowspan: _rowspan, ...rest } = placed.cell;
  const cell: TableCellData = { ...rest };
  if (placed.colspan > 1) cell.colspan = placed.colspan;
  if (placed.rowspan > 1) cell.rowspan = placed.rowspan;
  return cell;
}

/** Rebuilds rows from the model, each row's cells ordered by grid column. */
function toRows(model: TableModel): TableRowData[] {
  const byRow: PlacedCell[][] = model.rows.map(() => []);
  for (const placed of model.cells) byRow[placed.row]?.push(placed);
  return model.rows.map((row, r) => ({
    ...row,
    cells: byRow[r].sort((a, b) => a.col - b.col).map(writeCell),
  }));
}

/** Truncates to an integer in `[0, max]`; a non-finite value counts as 0. */
function clampIndex(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(Math.trunc(value), 0), Math.max(max, 0));
}

/** Orders and clamps a rect to the grid. Returns null for an empty grid. */
function clampRect(
  rect: CellRect,
  rowCount: number,
  columnCount: number,
): CellRect | null {
  if (rowCount === 0 || columnCount === 0) return null;
  const r1 = clampIndex(rect?.top, rowCount - 1);
  const r2 = clampIndex(rect?.bottom, rowCount - 1);
  const c1 = clampIndex(rect?.left, columnCount - 1);
  const c2 = clampIndex(rect?.right, columnCount - 1);
  return {
    top: Math.min(r1, r2),
    bottom: Math.max(r1, r2),
    left: Math.min(c1, c2),
    right: Math.max(c1, c2),
  };
}

/** The number of slots `[start, end]` shares with `[bandStart, bandEnd]`. */
function overlap(
  start: number,
  end: number,
  bandStart: number,
  bandEnd: number,
): number {
  return Math.max(0, Math.min(end, bandEnd) - Math.max(start, bandStart) + 1);
}

/** Drops rows no cell covers and renumbers the cells' rows to match. */
function dropUncoveredRows(model: TableModel): TableModel {
  const covered = model.rows.map(() => false);
  for (const placed of model.cells) {
    for (let r = placed.row; r < placed.row + placed.rowspan; r++) {
      covered[r] = true;
    }
  }
  const newIndex: number[] = [];
  let next = 0;
  for (let r = 0; r < covered.length; r++) {
    newIndex[r] = next;
    if (covered[r]) next++;
  }
  return {
    rows: model.rows.filter((_, r) => covered[r]),
    columnCount: model.columnCount,
    cells: model.cells.map((placed) => ({
      ...placed,
      row: newIndex[placed.row],
    })),
  };
}

function gridOf(rows: TableRowData[]): TableGrid {
  return buildTableGrid({ rows: normalizeTableRows(rows) });
}

/**
 * Repairs stored rows: pads ragged rows with empty cells, drops cells placed
 * past the 1000-column bound and writes back the spans `buildTableGrid`
 * resolves. Row and cell ids are kept.
 */
export function normalizeTableRows(rows: TableRowData[]): TableRowData[] {
  return toRows(toModel(rows));
}

/**
 * Inserts an empty row that takes grid index `at` (clamped to
 * `0..rowCount`). A cell spanning across `at` grows by one row instead of
 * getting a new cell in its columns. With `hasHeaderRow`, inserting at 0
 * inserts at 1, below the header.
 */
export function insertRow(
  rows: TableRowData[],
  at: number,
  opts?: { hasHeaderRow?: boolean },
): TableRowData[] {
  const model = toModel(rows);
  const rowCount = model.rows.length;
  let index = clampIndex(at, rowCount);
  if (opts?.hasHeaderRow && index === 0) index = Math.min(1, rowCount);

  const coveredColumns = new Set<number>();
  const cells: PlacedCell[] = model.cells.map((placed) => {
    if (placed.row >= index) return { ...placed, row: placed.row + 1 };
    if (placed.row + placed.rowspan - 1 >= index) {
      for (let c = placed.col; c < placed.col + placed.colspan; c++) {
        coveredColumns.add(c);
      }
      return { ...placed, rowspan: placed.rowspan + 1 };
    }
    return placed;
  });

  const newRow: TableRowData = { id: generateId(), cells: [] };
  for (let c = 0; c < model.columnCount; c++) {
    if (!coveredColumns.has(c)) {
      cells.push({
        cell: emptyCell(),
        row: index,
        col: c,
        rowspan: 1,
        colspan: 1,
      });
    }
  }

  const newRows = [...model.rows];
  newRows.splice(index, 0, newRow);
  return toRows({ rows: newRows, columnCount: model.columnCount, cells });
}

/**
 * Inserts an empty column that takes grid index `at` (clamped to
 * `0..columnCount`). A cell spanning across `at` grows by one column instead
 * of getting a new cell in its rows.
 */
export function insertColumn(rows: TableRowData[], at: number): TableRowData[] {
  const model = toModel(rows);
  const index = clampIndex(at, model.columnCount);

  const coveredRows = new Set<number>();
  const cells: PlacedCell[] = model.cells.map((placed) => {
    if (placed.col >= index) return { ...placed, col: placed.col + 1 };
    if (placed.col + placed.colspan - 1 >= index) {
      for (let r = placed.row; r < placed.row + placed.rowspan; r++) {
        coveredRows.add(r);
      }
      return { ...placed, colspan: placed.colspan + 1 };
    }
    return placed;
  });

  for (let r = 0; r < model.rows.length; r++) {
    if (!coveredRows.has(r)) {
      cells.push({
        cell: emptyCell(),
        row: r,
        col: index,
        rowspan: 1,
        colspan: 1,
      });
    }
  }

  return toRows({
    rows: model.rows,
    columnCount: model.columnCount + 1,
    cells,
  });
}

/**
 * Removes the rect's rows. A cell crossing them loses those rows; a cell whose
 * origin row is removed but whose span continues moves to the first row after
 * them, keeping its id and content.
 */
export function deleteRows(
  rows: TableRowData[],
  rect: CellRect,
): TableRowData[] {
  const model = toModel(rows);
  const band = clampRect(
    rect,
    model.rows.length,
    Math.max(model.columnCount, 1),
  );
  if (!band) return toRows(model);
  const { top, bottom } = band;
  const removed = bottom - top + 1;

  const cells: PlacedCell[] = [];
  for (const placed of model.cells) {
    const end = placed.row + placed.rowspan - 1;
    const rowspan = placed.rowspan - overlap(placed.row, end, top, bottom);
    if (rowspan === 0) continue;
    const row =
      placed.row < top
        ? placed.row
        : placed.row > bottom
          ? placed.row - removed
          : top;
    cells.push({ ...placed, row, rowspan });
  }

  const remaining = model.rows.filter((_, r) => r < top || r > bottom);
  return toRows(
    dropUncoveredRows({
      rows: remaining,
      columnCount: model.columnCount,
      cells,
    }),
  );
}

/**
 * Removes the rect's columns. A cell crossing them loses those columns; a
 * cell whose origin column is removed but whose span continues moves to the
 * first column after them, keeping its id and content. Rows left with no
 * covered slot are removed.
 */
export function deleteColumns(
  rows: TableRowData[],
  rect: CellRect,
): TableRowData[] {
  const model = toModel(rows);
  const band = clampRect(rect, model.rows.length, model.columnCount);
  if (!band) return toRows(model);
  const { left, right } = band;
  const removed = right - left + 1;

  const cells: PlacedCell[] = [];
  for (const placed of model.cells) {
    const end = placed.col + placed.colspan - 1;
    const colspan = placed.colspan - overlap(placed.col, end, left, right);
    if (colspan === 0) continue;
    const col =
      placed.col < left
        ? placed.col
        : placed.col > right
          ? placed.col - removed
          : left;
    cells.push({ ...placed, col, colspan });
  }

  return toRows(
    dropUncoveredRows({
      rows: model.rows,
      columnCount: model.columnCount - removed,
      cells,
    }),
  );
}

/**
 * Merges the rect into its top-left cell, which keeps its id and takes the
 * rect's spans. Its content becomes every merged cell's non-blank content in
 * reading order, or an empty paragraph when all are blank. The rect grows to
 * the smallest aligned rect first, so no span is cut.
 */
export function mergeCells(
  rows: TableRowData[],
  rect: CellRect,
): TableRowData[] {
  const model = toModel(rows);
  const grid = buildTableGrid({ rows: toRows(model) });
  const clamped = clampRect(rect, grid.rowCount, grid.columnCount);
  if (!clamped) return toRows(model);
  const { top, left, bottom, right } = expandTableSelection(
    grid,
    { row: clamped.top, col: clamped.left },
    { row: clamped.bottom, col: clamped.right },
  );

  const inside = (placed: PlacedCell): boolean =>
    placed.row >= top &&
    placed.row <= bottom &&
    placed.col >= left &&
    placed.col <= right;
  const merged = model.cells
    .filter(inside)
    .sort((a, b) => a.row - b.row || a.col - b.col);
  const content =
    merged
      .map((placed) => placed.cell.content)
      .filter((html) => typeof html === "string" && !isBlankRichText(html))
      .join("") || EMPTY_CONTENT;

  const origin = merged[0];
  const cells: PlacedCell[] = model.cells
    .filter((placed) => !inside(placed))
    .concat({
      cell: { ...origin.cell, content },
      row: top,
      col: left,
      rowspan: bottom - top + 1,
      colspan: right - left + 1,
    });
  return toRows({ rows: model.rows, columnCount: model.columnCount, cells });
}

/**
 * Returns the cell with id `cellId` to 1×1, keeping its id and content, and
 * fills every other slot it covered with a new empty cell. An unknown id
 * leaves the rows unchanged apart from normalization.
 */
export function splitCell(
  rows: TableRowData[],
  cellId: string,
): TableRowData[] {
  const model = toModel(rows);
  const target = model.cells.find((placed) => placed.cell.id === cellId);
  if (!target) return toRows(model);

  const cells: PlacedCell[] = model.cells.filter((placed) => placed !== target);
  for (let r = target.row; r < target.row + target.rowspan; r++) {
    for (let c = target.col; c < target.col + target.colspan; c++) {
      const cell =
        r === target.row && c === target.col ? target.cell : emptyCell();
      cells.push({ cell, row: r, col: c, rowspan: 1, colspan: 1 });
    }
  }
  return toRows({ rows: model.rows, columnCount: model.columnCount, cells });
}

/**
 * Whether the rect can be merged: it covers at least 2 cells, is aligned
 * (no span crosses its edge) and, with a header row, does not mix row 0 with
 * body rows.
 */
export function canMerge(
  rows: TableRowData[],
  rect: CellRect,
  hasHeaderRow: boolean,
): boolean {
  const grid = gridOf(rows);
  const clamped = clampRect(rect, grid.rowCount, grid.columnCount);
  if (!clamped) return false;
  const { top, left, bottom, right } = clamped;
  if (hasHeaderRow && top === 0 && bottom > 0) return false;

  const expanded = expandTableSelection(
    grid,
    { row: top, col: left },
    { row: bottom, col: right },
  );
  if (
    expanded.top !== top ||
    expanded.left !== left ||
    expanded.bottom !== bottom ||
    expanded.right !== right
  ) {
    return false;
  }

  const distinct = new Set<unknown>();
  for (let r = top; r <= bottom; r++) {
    for (let c = left; c <= right; c++) distinct.add(grid.slots[r][c]);
  }
  return distinct.size >= 2;
}

/** Whether the rect is exactly one cell's area and that cell spans. */
export function canSplit(rows: TableRowData[], rect: CellRect): boolean {
  const grid = gridOf(rows);
  const clamped = clampRect(rect, grid.rowCount, grid.columnCount);
  if (!clamped) return false;
  const entry = grid.slots[clamped.top][clamped.left];
  if (!entry) return false;
  return (
    entry.row === clamped.top &&
    entry.col === clamped.left &&
    entry.row + entry.rowspan - 1 === clamped.bottom &&
    entry.col + entry.colspan - 1 === clamped.right &&
    (entry.rowspan > 1 || entry.colspan > 1)
  );
}

/** Whether deleting the rect's rows leaves at least one row. */
export function canDeleteRows(rows: TableRowData[], rect: CellRect): boolean {
  const grid = gridOf(rows);
  const clamped = clampRect(rect, grid.rowCount, Math.max(grid.columnCount, 1));
  if (!clamped) return false;
  return !(clamped.top === 0 && clamped.bottom === grid.rowCount - 1);
}

/** Whether deleting the rect's columns leaves at least one column. */
export function canDeleteColumns(
  rows: TableRowData[],
  rect: CellRect,
): boolean {
  const grid = gridOf(rows);
  const clamped = clampRect(rect, grid.rowCount, grid.columnCount);
  if (!clamped) return false;
  return !(clamped.left === 0 && clamped.right === grid.columnCount - 1);
}
