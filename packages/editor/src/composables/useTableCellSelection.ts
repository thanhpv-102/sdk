import { computed, ref, watch, type ComputedRef, type Ref } from "vue";
import {
  expandTableSelection,
  type TableGrid,
  type TableGridCell,
} from "@templatical/types";
import type { CellRect } from "../utils/tableStructure";

/** A grid slot: `row` and `col` index `grid.slots`. */
export interface TableSlot {
  row: number;
  col: number;
}

export interface UseTableCellSelection {
  /** Where the selection started. Null when nothing is selected. */
  anchor: Ref<TableSlot | null>;
  /** Where the selection ends. Null when nothing is selected. */
  focus: Ref<TableSlot | null>;
  /** The id of the cell in edit mode, or null. */
  editingCellId: Ref<string | null>;
  /** The anchor-to-focus rectangle grown to cover every span it touches. */
  rect: ComputedRef<CellRect | null>;
  /** Ids of the cells inside `rect`, in reading order. */
  selectedCellIds: ComputedRef<string[]>;
  selectCell(pos: TableSlot): void;
  extendTo(pos: TableSlot): void;
  enterEdit(cellId: string): void;
  exitEdit(): void;
  clear(): void;
  moveEdit(dir: 1 | -1): void;
  onKeydown(e: KeyboardEvent): boolean;
}

/** Entries that cover at least one slot; colspan-0 entries lie past the column bound. */
function navigableCells(grid: TableGrid): TableGridCell[] {
  return grid.cells.filter((entry) => entry.colspan > 0);
}

function clampSlot(grid: TableGrid, pos: TableSlot): TableSlot | null {
  if (grid.rowCount === 0 || grid.columnCount === 0) return null;
  const clamp = (value: number, max: number): number =>
    Number.isFinite(value) ? Math.min(Math.max(Math.trunc(value), 0), max) : 0;
  return {
    row: clamp(pos.row, grid.rowCount - 1),
    col: clamp(pos.col, grid.columnCount - 1),
  };
}

function sameSlot(a: TableSlot | null, b: TableSlot | null): boolean {
  return a === b || (!!a && !!b && a.row === b.row && a.col === b.col);
}

/**
 * Cell selection and edit-mode state for one table block.
 *
 * `anchor` and `focus` are grid slot coordinates, always inside the grid.
 * When the grid changes they are clamped into it, an empty grid clears
 * everything, and an edited cell that left the grid ends edit mode while the
 * clamped selection stays. Reads no globals and touches no DOM; the component
 * owns focus and decides whether to call `preventDefault` from the boolean
 * `onKeydown` returns.
 */
export function useTableCellSelection(
  grid: () => TableGrid,
): UseTableCellSelection {
  const currentGrid = computed(grid);
  const anchor = ref<TableSlot | null>(null);
  const focus = ref<TableSlot | null>(null);
  const editingCellId = ref<string | null>(null);

  const rect = computed<CellRect | null>(() => {
    const g = currentGrid.value;
    const from = anchor.value && clampSlot(g, anchor.value);
    if (!from) return null;
    const to = (focus.value && clampSlot(g, focus.value)) ?? from;
    return expandTableSelection(g, from, to);
  });

  const selectedCellIds = computed<string[]>(() => {
    const r = rect.value;
    if (!r) return [];
    const ids: string[] = [];
    const seen = new Set<string>();
    for (const entry of navigableCells(currentGrid.value)) {
      if (
        entry.row >= r.top &&
        entry.row <= r.bottom &&
        entry.col >= r.left &&
        entry.col <= r.right &&
        !seen.has(entry.cell.id)
      ) {
        seen.add(entry.cell.id);
        ids.push(entry.cell.id);
      }
    }
    return ids;
  });

  function findCell(cellId: string): TableGridCell | undefined {
    return navigableCells(currentGrid.value).find(
      (entry) => entry.cell.id === cellId,
    );
  }

  function clear(): void {
    anchor.value = null;
    focus.value = null;
    editingCellId.value = null;
  }

  function selectCell(pos: TableSlot): void {
    const slot = clampSlot(currentGrid.value, pos);
    editingCellId.value = null;
    anchor.value = slot;
    focus.value = slot ? { ...slot } : null;
  }

  function extendTo(pos: TableSlot): void {
    if (!anchor.value) return;
    const slot = clampSlot(currentGrid.value, pos);
    if (slot) focus.value = slot;
  }

  function enterEdit(cellId: string): void {
    const entry = findCell(cellId);
    if (!entry) return;
    editingCellId.value = entry.cell.id;
    anchor.value = { row: entry.row, col: entry.col };
    focus.value = { row: entry.row, col: entry.col };
  }

  function exitEdit(): void {
    editingCellId.value = null;
  }

  function moveEdit(dir: 1 | -1): void {
    const id = editingCellId.value;
    if (id === null) return;
    const cells = navigableCells(currentGrid.value);
    const index = cells.findIndex((entry) => entry.cell.id === id);
    if (index === -1) return;
    const next = cells[Math.min(Math.max(index + dir, 0), cells.length - 1)];
    enterEdit(next.cell.id);
  }

  function onKeydown(e: KeyboardEvent): boolean {
    // Keys pressed while an IME composes text belong to the composition.
    if (e.isComposing) return false;
    if (editingCellId.value !== null) {
      if (e.key === "Escape") {
        exitEdit();
        return true;
      }
      if (e.key === "Tab") {
        moveEdit(e.shiftKey ? -1 : 1);
        return true;
      }
      return false;
    }
    if (!anchor.value) return false;
    if (e.key === "Enter") {
      const slot = clampSlot(currentGrid.value, anchor.value);
      const entry = slot && currentGrid.value.slots[slot.row]?.[slot.col];
      if (!entry) return false;
      enterEdit(entry.cell.id);
      return true;
    }
    if (e.key === "Escape") {
      clear();
      return true;
    }
    return false;
  }

  // Sync so the refs never hold a slot outside the grid between a change and
  // the next read.
  watch(
    currentGrid,
    (g) => {
      if (g.rowCount === 0 || g.columnCount === 0) {
        clear();
        return;
      }
      const nextAnchor = anchor.value && clampSlot(g, anchor.value);
      const nextFocus = focus.value && clampSlot(g, focus.value);
      if (!sameSlot(nextAnchor, anchor.value)) anchor.value = nextAnchor;
      if (!sameSlot(nextFocus, focus.value)) focus.value = nextFocus;
      if (editingCellId.value !== null && !findCell(editingCellId.value)) {
        editingCellId.value = null;
      }
    },
    { flush: "sync" },
  );

  return {
    anchor,
    focus,
    editingCellId,
    rect,
    selectedCellIds,
    selectCell,
    extendTo,
    enterEdit,
    exitEdit,
    clear,
    moveEdit,
    onKeydown,
  };
}
