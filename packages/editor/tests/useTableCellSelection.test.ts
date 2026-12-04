import { describe, expect, it } from "vitest";
import { ref } from "vue";
import { buildTableGrid, type TableRowData } from "@templatical/types";
import { useTableCellSelection } from "../src/composables/useTableCellSelection";

function cell(id: string, colspan?: number, rowspan?: number) {
  return { id, content: `<p>${id}</p>`, colspan, rowspan };
}

/**
 * 3×3 grid:
 *   a b c
 *   d e e      (e spans 2 columns and 2 rows)
 *   f e e
 */
function mergedRows(): TableRowData[] {
  return [
    { id: "r1", cells: [cell("a"), cell("b"), cell("c")] },
    { id: "r2", cells: [cell("d"), cell("e", 2, 2)] },
    { id: "r3", cells: [cell("f")] },
  ];
}

/** 2×2 grid: a b / c d */
function plainRows(): TableRowData[] {
  return [
    { id: "r1", cells: [cell("a"), cell("b")] },
    { id: "r2", cells: [cell("c"), cell("d")] },
  ];
}

function setup(initial: TableRowData[]) {
  const rows = ref<TableRowData[]>(initial);
  const selection = useTableCellSelection(() =>
    buildTableGrid({ rows: rows.value }),
  );
  return { rows, selection };
}

/** The suite runs in Node, which has no KeyboardEvent; the composable reads only these fields. */
function key(init: {
  key: string;
  shiftKey?: boolean;
  isComposing?: boolean;
}): KeyboardEvent {
  return { shiftKey: false, isComposing: false, ...init } as KeyboardEvent;
}

describe("useTableCellSelection", () => {
  it("starts with nothing selected", () => {
    const { selection } = setup(plainRows());
    expect(selection.anchor.value).toBeNull();
    expect(selection.focus.value).toBeNull();
    expect(selection.editingCellId.value).toBeNull();
    expect(selection.rect.value).toBeNull();
    expect(selection.selectedCellIds.value).toEqual([]);
  });

  it("selects one cell", () => {
    const { selection } = setup(plainRows());
    selection.selectCell({ row: 1, col: 0 });
    expect(selection.anchor.value).toEqual({ row: 1, col: 0 });
    expect(selection.focus.value).toEqual({ row: 1, col: 0 });
    expect(selection.rect.value).toEqual({
      top: 1,
      left: 0,
      bottom: 1,
      right: 0,
    });
    expect(selection.selectedCellIds.value).toEqual(["c"]);
  });

  it("selecting a slot of a merged cell covers the whole cell", () => {
    const { selection } = setup(mergedRows());
    selection.selectCell({ row: 2, col: 2 });
    expect(selection.rect.value).toEqual({
      top: 1,
      left: 1,
      bottom: 2,
      right: 2,
    });
    expect(selection.selectedCellIds.value).toEqual(["e"]);
  });

  it("extendTo across a merged cell expands the rect", () => {
    const { selection } = setup(mergedRows());
    selection.selectCell({ row: 0, col: 1 });
    selection.extendTo({ row: 1, col: 1 });
    expect(selection.anchor.value).toEqual({ row: 0, col: 1 });
    expect(selection.focus.value).toEqual({ row: 1, col: 1 });
    expect(selection.rect.value).toEqual({
      top: 0,
      left: 1,
      bottom: 2,
      right: 2,
    });
    expect(selection.selectedCellIds.value).toEqual(["b", "c", "e"]);
  });

  it("extendTo without an anchor does nothing", () => {
    const { selection } = setup(plainRows());
    selection.extendTo({ row: 1, col: 1 });
    expect(selection.anchor.value).toBeNull();
    expect(selection.focus.value).toBeNull();
    expect(selection.rect.value).toBeNull();
  });

  it("clamps selectCell and extendTo to the grid", () => {
    const { selection } = setup(plainRows());
    selection.selectCell({ row: -3, col: 9 });
    expect(selection.anchor.value).toEqual({ row: 0, col: 1 });
    selection.extendTo({ row: 7, col: -1 });
    expect(selection.focus.value).toEqual({ row: 1, col: 0 });
    expect(selection.selectedCellIds.value).toEqual(["a", "b", "c", "d"]);
  });

  it("selectCell leaves edit mode", () => {
    const { selection } = setup(plainRows());
    selection.enterEdit("b");
    selection.selectCell({ row: 1, col: 1 });
    expect(selection.editingCellId.value).toBeNull();
    expect(selection.anchor.value).toEqual({ row: 1, col: 1 });
  });

  it("enterEdit moves anchor and focus to the cell's origin", () => {
    const { selection } = setup(mergedRows());
    selection.selectCell({ row: 0, col: 0 });
    selection.enterEdit("e");
    expect(selection.editingCellId.value).toBe("e");
    expect(selection.anchor.value).toEqual({ row: 1, col: 1 });
    expect(selection.focus.value).toEqual({ row: 1, col: 1 });
  });

  it("enterEdit with an unknown id does nothing", () => {
    const { selection } = setup(plainRows());
    selection.selectCell({ row: 1, col: 1 });
    selection.enterEdit("missing");
    expect(selection.editingCellId.value).toBeNull();
    expect(selection.anchor.value).toEqual({ row: 1, col: 1 });
  });

  it("Enter edits the selected cell, Esc returns to selection, a second Esc clears", () => {
    const { selection } = setup(mergedRows());
    selection.selectCell({ row: 2, col: 2 });

    expect(selection.onKeydown(key({ key: "Enter" }))).toBe(true);
    expect(selection.editingCellId.value).toBe("e");
    expect(selection.anchor.value).toEqual({ row: 1, col: 1 });

    expect(selection.onKeydown(key({ key: "Escape" }))).toBe(true);
    expect(selection.editingCellId.value).toBeNull();
    expect(selection.anchor.value).toEqual({ row: 1, col: 1 });
    expect(selection.focus.value).toEqual({ row: 1, col: 1 });
    expect(selection.selectedCellIds.value).toEqual(["e"]);

    expect(selection.onKeydown(key({ key: "Escape" }))).toBe(true);
    expect(selection.anchor.value).toBeNull();
    expect(selection.focus.value).toBeNull();
    expect(selection.rect.value).toBeNull();
  });

  it("Enter uses the cell under the anchor in a multi-cell selection", () => {
    const { selection } = setup(plainRows());
    selection.selectCell({ row: 0, col: 1 });
    selection.extendTo({ row: 1, col: 0 });
    expect(selection.onKeydown(key({ key: "Enter" }))).toBe(true);
    expect(selection.editingCellId.value).toBe("b");
    expect(selection.selectedCellIds.value).toEqual(["b"]);
  });

  it("Enter is not handled while editing", () => {
    const { selection } = setup(plainRows());
    selection.enterEdit("a");
    expect(selection.onKeydown(key({ key: "Enter" }))).toBe(false);
    expect(selection.editingCellId.value).toBe("a");
  });

  it("leaves keys pressed during IME composition alone", () => {
    const { selection } = setup(plainRows());
    selection.enterEdit("a");
    expect(
      selection.onKeydown(key({ key: "Escape", isComposing: true })),
    ).toBe(false);
    expect(selection.editingCellId.value).toBe("a");
  });

  it("handles no key when nothing is selected", () => {
    const { selection } = setup(plainRows());
    for (const k of ["Enter", "Escape", "Tab"]) {
      expect(selection.onKeydown(key({ key: k }))).toBe(false);
    }
    expect(selection.anchor.value).toBeNull();
  });

  it("ignores Tab when a cell is selected but not edited", () => {
    const { selection } = setup(plainRows());
    selection.selectCell({ row: 0, col: 0 });
    expect(selection.onKeydown(key({ key: "Tab" }))).toBe(false);
    expect(selection.anchor.value).toEqual({ row: 0, col: 0 });
  });

  it("Tab and Shift+Tab move the edit in reading order", () => {
    const { selection } = setup(mergedRows());
    selection.enterEdit("c");
    expect(selection.onKeydown(key({ key: "Tab" }))).toBe(true);
    expect(selection.editingCellId.value).toBe("d");
    expect(selection.anchor.value).toEqual({ row: 1, col: 0 });
    selection.onKeydown(key({ key: "Tab" }));
    expect(selection.editingCellId.value).toBe("e");
    expect(selection.focus.value).toEqual({ row: 1, col: 1 });
    expect(selection.onKeydown(key({ key: "Tab", shiftKey: true }))).toBe(
      true,
    );
    expect(selection.editingCellId.value).toBe("d");
  });

  it("moveEdit(1) from the last cell stays on the last cell", () => {
    const { selection } = setup(mergedRows());
    selection.enterEdit("f");
    selection.moveEdit(1);
    expect(selection.editingCellId.value).toBe("f");
    expect(selection.anchor.value).toEqual({ row: 2, col: 0 });
  });

  it("moveEdit(-1) from the first cell stays on the first cell", () => {
    const { selection } = setup(mergedRows());
    selection.enterEdit("a");
    selection.moveEdit(-1);
    expect(selection.editingCellId.value).toBe("a");
    expect(selection.anchor.value).toEqual({ row: 0, col: 0 });
  });

  it("moveEdit does nothing when not editing", () => {
    const { selection } = setup(plainRows());
    selection.selectCell({ row: 0, col: 0 });
    selection.moveEdit(1);
    expect(selection.editingCellId.value).toBeNull();
    expect(selection.anchor.value).toEqual({ row: 0, col: 0 });
  });

  it("clear empties everything", () => {
    const { selection } = setup(plainRows());
    selection.enterEdit("d");
    selection.clear();
    expect(selection.anchor.value).toBeNull();
    expect(selection.focus.value).toBeNull();
    expect(selection.editingCellId.value).toBeNull();
  });

  it("a selection survives a grid change that removes the focused cell by clamping", () => {
    const { rows, selection } = setup(plainRows());
    selection.selectCell({ row: 0, col: 0 });
    selection.extendTo({ row: 1, col: 1 });
    rows.value = [{ id: "r1", cells: [cell("a"), cell("b")] }];
    expect(selection.anchor.value).toEqual({ row: 0, col: 0 });
    expect(selection.focus.value).toEqual({ row: 0, col: 1 });
    expect(selection.rect.value).toEqual({
      top: 0,
      left: 0,
      bottom: 0,
      right: 1,
    });
    expect(selection.selectedCellIds.value).toEqual(["a", "b"]);
  });

  it("a grid change that removes the edited cell ends editing and keeps the clamped selection", () => {
    const { rows, selection } = setup(plainRows());
    selection.enterEdit("d");
    rows.value = [{ id: "r1", cells: [cell("a"), cell("b")] }];
    expect(selection.editingCellId.value).toBeNull();
    expect(selection.anchor.value).toEqual({ row: 0, col: 1 });
    expect(selection.selectedCellIds.value).toEqual(["b"]);
  });

  it("a grid change that keeps the edited cell keeps editing", () => {
    const { rows, selection } = setup(plainRows());
    selection.enterEdit("a");
    rows.value = [{ id: "r1", cells: [cell("a"), cell("b")] }];
    expect(selection.editingCellId.value).toBe("a");
  });

  it("an empty grid clears the selection", () => {
    const { rows, selection } = setup(plainRows());
    selection.enterEdit("a");
    rows.value = [];
    expect(selection.anchor.value).toBeNull();
    expect(selection.focus.value).toBeNull();
    expect(selection.editingCellId.value).toBeNull();
  });

  it("selectCell on an empty grid selects nothing", () => {
    const { selection } = setup([]);
    selection.selectCell({ row: 0, col: 0 });
    expect(selection.anchor.value).toBeNull();
    expect(selection.rect.value).toBeNull();
  });

  it("skips cells past the column bound", () => {
    const { selection } = setup([
      { id: "r1", cells: [cell("wide", 1000), cell("over")] },
    ]);
    selection.selectCell({ row: 0, col: 999 });
    expect(selection.selectedCellIds.value).toEqual(["wide"]);
    selection.enterEdit("over");
    expect(selection.editingCellId.value).toBeNull();
    selection.enterEdit("wide");
    selection.moveEdit(1);
    expect(selection.editingCellId.value).toBe("wide");
  });
});
