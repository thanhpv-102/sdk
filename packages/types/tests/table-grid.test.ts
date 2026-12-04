import { describe, expect, it } from "vitest";
import { buildTableGrid, expandTableSelection } from "../src";
import type { TableCellData, TableRowData } from "../src";
import { expectLinear } from "./helpers/expectLinear";

type CellSpec = string | { id: string; colspan?: unknown; rowspan?: unknown };

/** Builds `rows` from ids, or from objects carrying (possibly bad) spans. */
function rowsOf(...rows: CellSpec[][]): TableRowData[] {
  return rows.map((cells, r) => ({
    id: `row-${r}`,
    cells: cells.map(
      (spec) =>
        (typeof spec === "string"
          ? { id: spec, content: spec }
          : { content: spec.id, ...spec }) as TableCellData,
    ),
  }));
}

/** The id covering each slot, with "." for a hole. */
function slotIds(rows: TableRowData[]): string[][] {
  return buildTableGrid({ rows }).slots.map((row) =>
    row.map((slot) => (slot ? slot.cell.id : ".")),
  );
}

describe("buildTableGrid", () => {
  it("3x3 without spans maps slots[r][c] to rows[r].cells[c]", () => {
    const rows = rowsOf(["a", "b", "c"], ["d", "e", "f"], ["g", "h", "i"]);
    const grid = buildTableGrid({ rows });

    expect(grid.rowCount).toBe(3);
    expect(grid.columnCount).toBe(3);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const slot = grid.slots[r][c];
        expect(slot?.cell).toBe(rows[r].cells[c]);
        expect(slot).toMatchObject({
          rowIndex: r,
          cellIndex: c,
          row: r,
          col: c,
          rowspan: 1,
          colspan: 1,
        });
      }
    }
    expect(grid.cells.map((entry) => entry.cell.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
      "h",
      "i",
    ]);
  });

  it("colspan 2 in row 0 makes columnCount 3 for rows of [2 cells],[3 cells]", () => {
    const rows = rowsOf([{ id: "a", colspan: 2 }, "b"], ["c", "d", "e"]);
    const grid = buildTableGrid({ rows });

    expect(grid.columnCount).toBe(3);
    expect(slotIds(rows)).toEqual([
      ["a", "a", "b"],
      ["c", "d", "e"],
    ]);
    expect(grid.cells[0]).toMatchObject({ col: 0, colspan: 2, rowspan: 1 });
    expect(grid.cells[1]).toMatchObject({ col: 2, colspan: 1 });
  });

  it("rowspan 2 at (0,0) shifts row 1's first listed cell to col 1", () => {
    const rows = rowsOf([{ id: "a", rowspan: 2 }, "b"], ["c"]);
    const grid = buildTableGrid({ rows });

    expect(grid.slots[1][0]?.cell.id).toBe("a");
    expect(grid.slots[1][1]?.cell.id).toBe(rows[1].cells[0].id);
    expect(grid.slots[1][1]).toMatchObject({
      rowIndex: 1,
      cellIndex: 0,
      row: 1,
      col: 1,
    });
    expect(grid.columnCount).toBe(2);
  });

  it("a ragged short row leaves null slots", () => {
    const rows = rowsOf(["a", "b", "c"], ["d"], []);
    const grid = buildTableGrid({ rows });

    expect(grid.rowCount).toBe(3);
    expect(grid.columnCount).toBe(3);
    expect(grid.slots[1]).toEqual([grid.cells[3], null, null]);
    expect(grid.slots[2]).toEqual([null, null, null]);
  });

  it.each([0, -1, "2", null, 2.5])("span %s counts as 1", (bad) => {
    const rows = rowsOf(
      [{ id: "a", colspan: bad, rowspan: bad }, "b"],
      ["c", "d"],
    );
    const grid = buildTableGrid({ rows });

    expect(grid.cells[0].colspan).toBe(1);
    expect(grid.cells[0].rowspan).toBe(1);
    expect(grid.columnCount).toBe(2);
    expect(slotIds(rows)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("rowspan past the last row is clamped to the remaining rows", () => {
    const rows = rowsOf(
      [{ id: "a", rowspan: 5 }, "b"],
      ["c", { id: "d", rowspan: 9 }],
    );
    const grid = buildTableGrid({ rows });

    expect(grid.rowCount).toBe(2);
    expect(grid.slots).toHaveLength(2);
    expect(grid.cells[0]).toMatchObject({ rowspan: 2, colspan: 1 });
    const d = grid.cells.find((entry) => entry.cell.id === "d");
    expect(d).toMatchObject({ row: 1, col: 2, rowspan: 1, colspan: 1 });
    expect(slotIds(rows)).toEqual([
      ["a", "b", "."],
      ["a", "c", "d"],
    ]);
  });

  it("an overlapping colspan stops at the occupied slot", () => {
    const rows = rowsOf(
      ["a", { id: "b", rowspan: 2 }],
      [{ id: "c", colspan: 3 }],
    );
    const grid = buildTableGrid({ rows });

    const c = grid.cells.find((entry) => entry.cell.id === "c");
    expect(c).toMatchObject({ row: 1, col: 0, colspan: 1, rowspan: 1 });
    expect(grid.columnCount).toBe(2);
    expect(slotIds(rows)).toEqual([
      ["a", "b"],
      ["c", "b"],
    ]);
  });

  it("a cell with no free slot left in its row is placed past the widest row", () => {
    const rows = rowsOf([{ id: "a", colspan: 2, rowspan: 2 }], ["b"]);
    const grid = buildTableGrid({ rows });

    expect(grid.cells[1]).toMatchObject({ row: 1, col: 2, colspan: 1 });
    expect(grid.columnCount).toBe(3);
    expect(slotIds(rows)).toEqual([
      ["a", "a", "."],
      ["a", "a", "b"],
    ]);
  });

  it("lists cells in reading order when a rowspan sits left of a later row", () => {
    const rows = rowsOf(["a", { id: "b", rowspan: 2 }, "c"], ["d", "e"]);
    const grid = buildTableGrid({ rows });

    expect(
      grid.cells.map((entry) => [entry.cell.id, entry.row, entry.col]),
    ).toEqual([
      ["a", 0, 0],
      ["b", 0, 1],
      ["c", 0, 2],
      ["d", 1, 0],
      ["e", 1, 2],
    ]);
  });

  it("caps a colspan at 1000, as the HTML table model does", () => {
    const rows = rowsOf([{ id: "a", colspan: 1_000_000_000 }]);
    const grid = buildTableGrid({ rows });

    expect(grid.cells[0].colspan).toBe(1000);
    expect(grid.columnCount).toBe(1000);
  });

  it("bounds the grid at 1000 columns: 1000 cells of colspan 1000 plus 1000 empty rows", () => {
    const rows: TableRowData[] = [
      {
        id: "row-0",
        cells: Array.from({ length: 1000 }, (_, c) => ({
          id: `c${c}`,
          content: "",
          colspan: 1000,
        })) as TableCellData[],
      },
      ...Array.from({ length: 1000 }, (_, r) => ({
        id: `row-${r + 1}`,
        cells: [],
      })),
    ];
    const grid = buildTableGrid({ rows });

    expect(grid.rowCount).toBe(1001);
    expect(grid.columnCount).toBe(1000);
    expect(grid.slots.every((row) => row.length === 1000)).toBe(true);
    // No listed cell is dropped: the first takes the full width, the rest
    // sit at the bound with no slots.
    expect(grid.cells).toHaveLength(1000);
    expect(grid.cells[0]).toMatchObject({ col: 0, colspan: 1000 });
    expect(grid.cells[1]).toMatchObject({ col: 1000, colspan: 0 });
    expect(grid.cells[999]).toMatchObject({ col: 1000, colspan: 0 });
    for (const entry of grid.cells) {
      expect(entry.col + entry.colspan).toBeLessThanOrEqual(grid.columnCount);
    }
  });

  it("cuts a colspan that would reach past column 1000 and keeps later cells with no slots", () => {
    const rows = rowsOf(
      [{ id: "a", colspan: 998 }, { id: "b", colspan: 5 }, "c"],
      ["d"],
    );
    const grid = buildTableGrid({ rows });

    expect(grid.columnCount).toBe(1000);
    expect(grid.cells.map((e) => [e.cell.id, e.col, e.colspan])).toEqual([
      ["a", 0, 998],
      ["b", 998, 2],
      ["c", 1000, 0],
      ["d", 0, 1],
    ]);
    expect(grid.slots[0][999]?.cell.id).toBe("b");
    expect(grid.slots[1][1]).toBeNull();
    expect(grid.slots.flat().some((slot) => slot?.cell.id === "c")).toBe(false);
  });

  it("is empty for a table with no rows", () => {
    expect(buildTableGrid({ rows: [] })).toEqual({
      rowCount: 0,
      columnCount: 0,
      slots: [],
      cells: [],
    });
  });

  it("buildTableGrid is linear: 200x200 grid completes under the expectLinear helper", () => {
    expectLinear((n) => {
      const side = Math.round(Math.sqrt(n));
      const rows: TableRowData[] = Array.from({ length: side }, (_, r) => ({
        id: `r${r}`,
        cells: Array.from({ length: side }, (_, c) => ({
          id: `c${r}-${c}`,
          content: "",
        })),
      }));
      return () => buildTableGrid({ rows });
    }, 200 * 200);
  });
});

describe("expandTableSelection", () => {
  it("expandTableSelection grows to cover a merged cell the rectangle touches", () => {
    const rows = rowsOf([{ id: "a", rowspan: 2, colspan: 2 }, "b"], ["c"]);
    const grid = buildTableGrid({ rows });

    expect(
      expandTableSelection(grid, { row: 1, col: 1 }, { row: 1, col: 2 }),
    ).toEqual({
      top: 0,
      left: 0,
      bottom: 1,
      right: 2,
    });
  });

  it("orders the corners whichever way the selection was dragged", () => {
    const rows = rowsOf(["a", "b", "c"], ["d", "e", "f"]);
    const grid = buildTableGrid({ rows });

    expect(
      expandTableSelection(grid, { row: 1, col: 2 }, { row: 0, col: 1 }),
    ).toEqual({
      top: 0,
      left: 1,
      bottom: 1,
      right: 2,
    });
  });

  it("keeps growing when a span it pulls in touches another span", () => {
    // a covers (0,0)-(1,0); b covers (1,1)-(2,1); c covers (2,2)-(2,3).
    const rows = rowsOf(
      [{ id: "a", rowspan: 2 }, "x", "y", "z"],
      [{ id: "b", rowspan: 2 }, "w", "v"],
      [{ id: "q" }, { id: "c", colspan: 2 }],
    );
    const grid = buildTableGrid({ rows });
    expect(slotIds(rows)).toEqual([
      ["a", "x", "y", "z"],
      ["a", "b", "w", "v"],
      ["q", "b", "c", "c"],
    ]);

    expect(
      expandTableSelection(grid, { row: 0, col: 0 }, { row: 0, col: 1 }),
    ).toEqual({
      top: 0,
      left: 0,
      bottom: 2,
      right: 1,
    });
    expect(
      expandTableSelection(grid, { row: 1, col: 2 }, { row: 2, col: 2 }),
    ).toEqual({
      top: 1,
      left: 2,
      bottom: 2,
      right: 3,
    });
  });
});
