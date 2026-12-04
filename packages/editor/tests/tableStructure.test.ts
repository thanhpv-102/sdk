import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TableRowData } from "@templatical/types";

let idCounter = 0;
vi.mock("@templatical/types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@templatical/types")>()),
  generateId: () => `new-${++idCounter}`,
}));

import {
  canDeleteColumns,
  canDeleteRows,
  canMerge,
  canSplit,
  deleteColumns,
  deleteRows,
  insertColumn,
  insertRow,
  mergeCells,
  normalizeTableRows,
  splitCell,
} from "../src/utils/tableStructure";

const EMPTY = "<p></p>";

function grid2x2(): TableRowData[] {
  return [
    {
      id: "r1",
      cells: [
        { id: "a", content: "<p>A</p>" },
        { id: "b", content: "<p>B</p>" },
      ],
    },
    {
      id: "r2",
      cells: [
        { id: "c", content: EMPTY },
        { id: "d", content: "<p>D</p>" },
      ],
    },
  ];
}

function merged2x2(): TableRowData[] {
  return [
    {
      id: "r1",
      cells: [
        {
          id: "a",
          content: "<p>A</p><p>B</p><p>D</p>",
          colspan: 2,
          rowspan: 2,
        },
      ],
    },
    { id: "r2", cells: [] },
  ];
}

beforeEach(() => {
  idCounter = 0;
});

describe("normalizeTableRows", () => {
  it("pads ragged rows with empty cells and clamps spans", () => {
    const rows: TableRowData[] = [
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", colspan: 1 },
          { id: "b", content: "<p>B</p>" },
          { id: "c", content: "<p>C</p>" },
        ],
      },
      { id: "r2", cells: [{ id: "d", content: "<p>D</p>", rowspan: 5 }] },
      { id: "r3", cells: [{ id: "e", content: "<p>E</p>", colspan: 2.5 }] },
    ];
    const before = structuredClone(rows);

    expect(normalizeTableRows(rows)).toEqual([
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>" },
          { id: "b", content: "<p>B</p>" },
          { id: "c", content: "<p>C</p>" },
        ],
      },
      {
        id: "r2",
        cells: [
          { id: "d", content: "<p>D</p>", rowspan: 2 },
          { id: "new-1", content: EMPTY },
          { id: "new-2", content: EMPTY },
        ],
      },
      {
        id: "r3",
        cells: [
          { id: "e", content: "<p>E</p>" },
          { id: "new-3", content: EMPTY },
        ],
      },
    ]);
    expect(rows).toEqual(before);
  });

  it("drops a cell placed past the 1000-column bound", () => {
    const rows: TableRowData[] = [
      {
        id: "r1",
        cells: [
          { id: "wide", content: "<p>W</p>", colspan: 1000 },
          { id: "lost", content: "<p>L</p>" },
        ],
      },
    ];

    expect(normalizeTableRows(rows)).toEqual([
      {
        id: "r1",
        cells: [{ id: "wide", content: "<p>W</p>", colspan: 1000 }],
      },
    ]);
  });

  it("returns an empty table for an empty table", () => {
    expect(normalizeTableRows([])).toEqual([]);
  });
});

describe("mergeCells", () => {
  it("merges a 2×2 rect into the top-left cell, skipping blank content", () => {
    const rows = grid2x2();
    const before = structuredClone(rows);

    expect(mergeCells(rows, { top: 0, left: 0, bottom: 1, right: 1 })).toEqual(
      merged2x2(),
    );
    expect(rows).toEqual(before);
  });

  it("gives an empty paragraph when every merged cell is blank", () => {
    const rows: TableRowData[] = [
      {
        id: "r1",
        cells: [
          { id: "a", content: EMPTY },
          { id: "b", content: "<p> </p>" },
          { id: "c", content: "<p>C</p>" },
        ],
      },
    ];

    expect(mergeCells(rows, { top: 0, left: 0, bottom: 0, right: 1 })).toEqual([
      {
        id: "r1",
        cells: [
          { id: "a", content: EMPTY, colspan: 2 },
          { id: "c", content: "<p>C</p>" },
        ],
      },
    ]);
  });
});

describe("splitCell", () => {
  it("returns the merged cell to 1×1 and fills its slots with empty cells", () => {
    const rows = merged2x2();
    const before = structuredClone(rows);

    expect(splitCell(rows, "a")).toEqual([
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p><p>B</p><p>D</p>" },
          { id: "new-1", content: EMPTY },
        ],
      },
      {
        id: "r2",
        cells: [
          { id: "new-2", content: EMPTY },
          { id: "new-3", content: EMPTY },
        ],
      },
    ]);
    expect(rows).toEqual(before);
  });

  it("leaves the table as is for an unknown id", () => {
    expect(splitCell(grid2x2(), "missing")).toEqual(grid2x2());
  });
});

describe("insertColumn", () => {
  it("widens a colspan cell it passes through instead of adding a cell", () => {
    const rows: TableRowData[] = [
      { id: "r1", cells: [{ id: "a", content: "<p>A</p>", colspan: 2 }] },
      {
        id: "r2",
        cells: [
          { id: "b", content: "<p>B</p>" },
          { id: "c", content: "<p>C</p>" },
        ],
      },
    ];

    expect(insertColumn(rows, 1)).toEqual([
      { id: "r1", cells: [{ id: "a", content: "<p>A</p>", colspan: 3 }] },
      {
        id: "r2",
        cells: [
          { id: "b", content: "<p>B</p>" },
          { id: "new-1", content: EMPTY },
          { id: "c", content: "<p>C</p>" },
        ],
      },
    ]);
  });

  it("adds a cell to every row at the table edge", () => {
    const rows: TableRowData[] = [
      { id: "r1", cells: [{ id: "a", content: "<p>A</p>", colspan: 2 }] },
      {
        id: "r2",
        cells: [
          { id: "b", content: "<p>B</p>" },
          { id: "c", content: "<p>C</p>" },
        ],
      },
    ];

    expect(insertColumn(rows, 2)).toEqual([
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", colspan: 2 },
          { id: "new-1", content: EMPTY },
        ],
      },
      {
        id: "r2",
        cells: [
          { id: "b", content: "<p>B</p>" },
          { id: "c", content: "<p>C</p>" },
          { id: "new-2", content: EMPTY },
        ],
      },
    ]);
  });
});

describe("insertRow", () => {
  function headerTable(): TableRowData[] {
    return [
      { id: "h", cells: [{ id: "h1", content: "<p>H</p>" }] },
      { id: "r1", cells: [{ id: "x", content: "<p>X</p>" }] },
    ];
  }

  it("inserts below the header when inserting at 0 with a header row", () => {
    expect(insertRow(headerTable(), 0, { hasHeaderRow: true })).toEqual([
      { id: "h", cells: [{ id: "h1", content: "<p>H</p>" }] },
      { id: "new-1", cells: [{ id: "new-2", content: EMPTY }] },
      { id: "r1", cells: [{ id: "x", content: "<p>X</p>" }] },
    ]);
  });

  it("inserts at 0 without a header row", () => {
    expect(insertRow(headerTable(), 0)).toEqual([
      { id: "new-1", cells: [{ id: "new-2", content: EMPTY }] },
      { id: "h", cells: [{ id: "h1", content: "<p>H</p>" }] },
      { id: "r1", cells: [{ id: "x", content: "<p>X</p>" }] },
    ]);
  });

  it("widens a rowspan cell it passes through instead of adding a cell", () => {
    const rows: TableRowData[] = [
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", rowspan: 2 },
          { id: "b", content: "<p>B</p>" },
        ],
      },
      { id: "r2", cells: [{ id: "c", content: "<p>C</p>" }] },
    ];

    expect(insertRow(rows, 1)).toEqual([
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", rowspan: 3 },
          { id: "b", content: "<p>B</p>" },
        ],
      },
      { id: "new-1", cells: [{ id: "new-2", content: EMPTY }] },
      { id: "r2", cells: [{ id: "c", content: "<p>C</p>" }] },
    ]);
  });

  it("clamps an out-of-range index to the end", () => {
    expect(insertRow(headerTable(), 99)).toEqual([
      ...headerTable(),
      { id: "new-1", cells: [{ id: "new-2", content: EMPTY }] },
    ]);
  });
});

describe("deleteRows", () => {
  it("moves a rowspan cell whose origin row is deleted into the next row", () => {
    const rows: TableRowData[] = [
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", rowspan: 2 },
          { id: "b", content: "<p>B</p>" },
        ],
      },
      { id: "r2", cells: [{ id: "c", content: "<p>C</p>" }] },
    ];
    const before = structuredClone(rows);

    expect(deleteRows(rows, { top: 0, left: 1, bottom: 0, right: 1 })).toEqual([
      {
        id: "r2",
        cells: [
          { id: "a", content: "<p>A</p>" },
          { id: "c", content: "<p>C</p>" },
        ],
      },
    ]);
    expect(rows).toEqual(before);
  });

  it("shrinks a rowspan that crosses the deleted rows", () => {
    const rows: TableRowData[] = [
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", rowspan: 3 },
          { id: "b", content: "<p>B</p>" },
        ],
      },
      { id: "r2", cells: [{ id: "c", content: "<p>C</p>" }] },
      { id: "r3", cells: [{ id: "d", content: "<p>D</p>" }] },
    ];

    expect(deleteRows(rows, { top: 1, left: 1, bottom: 1, right: 1 })).toEqual([
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", rowspan: 2 },
          { id: "b", content: "<p>B</p>" },
        ],
      },
      { id: "r3", cells: [{ id: "d", content: "<p>D</p>" }] },
    ]);
  });
});

describe("deleteColumns", () => {
  function wideTable(): TableRowData[] {
    return [
      { id: "r1", cells: [{ id: "a", content: "<p>A</p>", colspan: 3 }] },
      {
        id: "r2",
        cells: [
          { id: "b", content: "<p>B</p>" },
          { id: "c", content: "<p>C</p>" },
          { id: "d", content: "<p>D</p>" },
        ],
      },
    ];
  }

  it("shrinks a colspan that crosses the deleted column", () => {
    expect(
      deleteColumns(wideTable(), { top: 1, left: 1, bottom: 1, right: 1 }),
    ).toEqual([
      { id: "r1", cells: [{ id: "a", content: "<p>A</p>", colspan: 2 }] },
      {
        id: "r2",
        cells: [
          { id: "b", content: "<p>B</p>" },
          { id: "d", content: "<p>D</p>" },
        ],
      },
    ]);
  });

  it("keeps a colspan cell whose origin column is deleted", () => {
    expect(
      deleteColumns(wideTable(), { top: 1, left: 0, bottom: 1, right: 1 }),
    ).toEqual([
      { id: "r1", cells: [{ id: "a", content: "<p>A</p>" }] },
      { id: "r2", cells: [{ id: "d", content: "<p>D</p>" }] },
    ]);
  });
});

describe("canMerge", () => {
  it("refuses a rect that crosses the header row and the body", () => {
    const rect = { top: 0, left: 0, bottom: 1, right: 0 };
    expect(canMerge(grid2x2(), rect, true)).toBe(false);
    expect(canMerge(grid2x2(), rect, false)).toBe(true);
  });

  it("allows a merge inside the header row", () => {
    expect(
      canMerge(grid2x2(), { top: 0, left: 0, bottom: 0, right: 1 }, true),
    ).toBe(true);
  });

  it("refuses a single cell and an unaligned rect", () => {
    expect(
      canMerge(grid2x2(), { top: 0, left: 0, bottom: 0, right: 0 }, false),
    ).toBe(false);
    const rows: TableRowData[] = [
      {
        id: "r1",
        cells: [
          { id: "a", content: "<p>A</p>", colspan: 2 },
          { id: "b", content: "<p>B</p>" },
        ],
      },
      {
        id: "r2",
        cells: [
          { id: "c", content: "<p>C</p>" },
          { id: "d", content: "<p>D</p>" },
          { id: "e", content: "<p>E</p>" },
        ],
      },
    ];
    expect(
      canMerge(rows, { top: 0, left: 1, bottom: 1, right: 2 }, false),
    ).toBe(false);
  });
});

describe("canSplit", () => {
  it("is true for exactly one spanned cell's area", () => {
    expect(
      canSplit(merged2x2(), { top: 0, left: 0, bottom: 1, right: 1 }),
    ).toBe(true);
  });

  it("is false for a 1×1 cell or a multi-cell rect", () => {
    expect(canSplit(grid2x2(), { top: 0, left: 0, bottom: 0, right: 0 })).toBe(
      false,
    );
    expect(canSplit(grid2x2(), { top: 0, left: 0, bottom: 1, right: 1 })).toBe(
      false,
    );
  });
});

describe("canDeleteRows / canDeleteColumns", () => {
  it("is false when the rect covers every row", () => {
    expect(
      canDeleteRows(grid2x2(), { top: 0, left: 0, bottom: 1, right: 0 }),
    ).toBe(false);
    expect(
      canDeleteRows(grid2x2(), { top: 1, left: 0, bottom: 1, right: 0 }),
    ).toBe(true);
  });

  it("is false when the rect covers every column", () => {
    expect(
      canDeleteColumns(grid2x2(), { top: 0, left: 0, bottom: 0, right: 1 }),
    ).toBe(false);
    expect(
      canDeleteColumns(grid2x2(), { top: 0, left: 1, bottom: 0, right: 1 }),
    ).toBe(true);
  });
});

describe("robustness", () => {
  it("does not throw on an empty table or out-of-range input", () => {
    const rect = { top: -5, left: -5, bottom: 99, right: 99 };
    expect(insertRow([], 3)).toEqual([{ id: "new-1", cells: [] }]);
    expect(insertColumn([], -1)).toEqual([]);
    expect(deleteRows([], rect)).toEqual([]);
    expect(deleteColumns([], rect)).toEqual([]);
    expect(mergeCells([], rect)).toEqual([]);
    expect(canMerge([], rect, true)).toBe(false);
    expect(canSplit([], rect)).toBe(false);
    expect(canDeleteRows([], rect)).toBe(false);
    expect(canDeleteColumns([], rect)).toBe(false);
    expect(deleteRows(grid2x2(), rect)).toEqual([]);
    expect(mergeCells(grid2x2(), rect)).toEqual(merged2x2());
  });
});
