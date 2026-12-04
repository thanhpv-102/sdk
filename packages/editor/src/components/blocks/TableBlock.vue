<script setup lang="ts">
import { useI18n } from "../../composables/useI18n";
import {
  buildTableGrid,
  createTableBlock,
  isBlankRichText,
  plainTextToRichText,
  type TableBlock as TableBlockType,
  type TableGridCell,
  type TableRowData,
  type ViewportSize,
} from "@templatical/types";
import { Plus, Table } from "@lucide/vue";
import { useElementBounding, useEventListener } from "@vueuse/core";
import {
  computed,
  defineAsyncComponent,
  inject,
  nextTick,
  onUpdated,
  ref,
  shallowRef,
  watch,
} from "vue";
import {
  CAPABILITIES_KEY,
  EDITOR_KEY,
  FONTS_MANAGER_KEY,
  READ_ONLY_SURFACE_KEY,
  requireInject,
} from "../../keys";
import {
  useTableCellSelection,
  type TableSlot,
} from "../../composables/useTableCellSelection";
import { usePopoverPosition } from "../../composables/usePopoverPosition";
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
  splitCell,
  type CellRect,
} from "../../utils/tableStructure";
import TableCellContent from "./TableCellContent.vue";
import TableEditorBar from "./TableEditorBar.vue";

const TableCellEditor = defineAsyncComponent(
  () => import("./TableCellEditor.vue"),
);

const props = defineProps<{
  block: TableBlockType;
  viewport: ViewportSize;
}>();

const { t } = useI18n();
const editor = requireInject(EDITOR_KEY, "TableBlock");
const fontsManager = requireInject(FONTS_MANAGER_KEY, "TableBlock");
const readOnly = inject(READ_ONLY_SURFACE_KEY, null);
const caps = inject(CAPABILITIES_KEY, null);

const hasRows = computed(() => props.block.rows.length > 0);
const grid = computed(() => buildTableGrid(props.block));
const selection = useTableCellSelection(() => grid.value);

const interactive = computed(() => !readOnly?.value);
const isBlockSelected = computed(
  () => editor.state.selectedBlockId === props.block.id,
);
const isLegacy = computed(() => props.block.cellFormat !== "html");
// Insert, delete, merge and split are structural, so only the default
// language makes them.
const structureLocked = computed(() => !!editor.activeLocale?.value);
// Converting a legacy table is itself structural; until the default language
// has done it, a translated locale cannot edit the cells.
const legacyLocked = computed(() => isLegacy.value && structureLocked.value);
// A table another collaborator holds is theirs to edit: its cells can be
// neither selected nor edited here. Same check as the canvas's block select.
const peerLocked = computed(
  () => caps?.collaboration?.lockOf(props.block.id) != null,
);

interface DisplayRow {
  key: string;
  cellTag: "th" | "td";
  cells: TableGridCell[];
}

const displayRows = computed((): DisplayRow[] => {
  const byRow: TableGridCell[][] = Array.from(
    { length: grid.value.rowCount },
    () => [],
  );
  // A colspan-0 entry lies past the column bound and covers no slot.
  for (const entry of grid.value.cells) {
    if (entry.colspan > 0) byRow[entry.row].push(entry);
  }
  // Every row sits in one row group, as in the rendered email: a row group
  // ends a rowspan, so a header cell spanning into the body needs the body
  // rows in the same group.
  return byRow.map((cells, index) => ({
    key: props.block.rows[index]?.id ?? `row-${index}`,
    cellTag: props.block.hasHeaderRow && index === 0 ? "th" : "td",
    cells,
  }));
});

const tableStyle = computed((): Record<string, string> => {
  const style: Record<string, string> = {
    width: "100%",
    borderCollapse: "collapse",
    fontSize: `${props.block.fontSize}px`,
    textAlign: props.block.textAlign,
    fontFamily: props.block.fontFamily
      ? fontsManager.resolveFontFamily(props.block.fontFamily)
      : "inherit",
  };
  // Unset color = inherit the canvas text color (the document `textColor`).
  if (props.block.color) {
    style.color = props.block.color;
  }
  return style;
});

const cellStyle = computed((): Record<string, string> => ({
  border: `${props.block.borderWidth}px solid ${props.block.borderColor}`,
  padding: `${props.block.cellPadding}px`,
  textAlign: props.block.textAlign,
}));

const headerCellStyle = computed((): Record<string, string> => ({
  ...cellStyle.value,
  fontWeight: "bold",
  backgroundColor: props.block.headerBackgroundColor || "transparent",
}));

const selectedIds = computed(() => new Set(selection.selectedCellIds.value));

function isSelected(entry: TableGridCell): boolean {
  return (
    selection.editingCellId.value === null &&
    selectedIds.value.has(entry.cell.id)
  );
}

function isEditing(entry: TableGridCell): boolean {
  return selection.editingCellId.value === entry.cell.id;
}

/** Stored HTML; a legacy cell is shown as the HTML its conversion produces. */
function cellHtml(entry: TableGridCell): string {
  const content = entry.cell.content ?? "";
  return isLegacy.value ? plainTextToRichText(content) : content;
}

function showsPlaceholder(entry: TableGridCell): boolean {
  return interactive.value && isBlankRichText(cellHtml(entry));
}

function slotOf(entry: TableGridCell): TableSlot {
  return { row: entry.row, col: entry.col };
}

// --- Focus and positioning ---

const tableRef = ref<HTMLTableElement | null>(null);

/** Keys reach the table's keydown listener only while it holds focus. */
function focusTable(): void {
  tableRef.value?.focus({ preventScroll: true });
}

// The top-left selected cell anchors the bar and the cell's text toolbar.
const anchorCellEl = shallowRef<HTMLElement | null>(null);
function syncAnchorCell(): void {
  const rect = selection.rect.value;
  anchorCellEl.value = rect
    ? (tableRef.value?.querySelector<HTMLElement>(
        `[data-testid="table-cell-${rect.top}-${rect.left}"]`,
      ) ?? null)
    : null;
}
watch(() => selection.rect.value, syncAnchorCell, { flush: "post" });
// A structural change or a header toggle can put a different element at the
// same slot.
onUpdated(syncAnchorCell);

const { top: anchorTop, left: anchorLeft } = useElementBounding(anchorCellEl);
// Same placement as `useEditableTextBlock`: popover-root-local coordinates,
// 8px above the anchor.
const { toLocal } = usePopoverPosition();
const toolbarPosition = computed(() =>
  toLocal({ top: anchorTop.value - 8, left: anchorLeft.value }),
);

const showBar = computed(
  () =>
    interactive.value &&
    !peerLocked.value &&
    isBlockSelected.value &&
    selection.rect.value !== null &&
    selection.editingCellId.value === null,
);

// --- Selection lifecycle ---

watch(isBlockSelected, (selected) => {
  if (!selected) selection.clear();
});
watch(interactive, (value) => {
  if (!value) selection.clear();
});

/** A saved-blocks pick session owns clicks, so they go to the block wrapper. */
function isPicking(): boolean {
  return caps?.savedBlocks?.isPicking.value === true;
}

function startEdit(cellId: string): void {
  if (legacyLocked.value || peerLocked.value) return;
  selection.enterEdit(cellId);
}

function onCellClick(entry: TableGridCell, event: MouseEvent): void {
  // A peer-locked click goes on to the block wrapper, whose select handler
  // refuses it.
  if (!interactive.value || isPicking() || peerLocked.value) return;
  event.stopPropagation();
  const id = entry.cell.id;
  if (isEditing(entry)) return;
  const pos = slotOf(entry);
  const ids = selection.selectedCellIds.value;
  if (!isBlockSelected.value) {
    editor.selectBlock(props.block.id);
    selection.selectCell(pos);
  } else if (event.shiftKey && selection.anchor.value) {
    selection.extendTo(pos);
  } else if (
    selection.editingCellId.value === null &&
    ids.length === 1 &&
    ids[0] === id
  ) {
    startEdit(id);
  } else {
    selection.selectCell(pos);
  }
  if (selection.editingCellId.value === null) focusTable();
}

// Drag selection: the press records the start; the first drag into another
// cell selects it as the anchor, and every later one extends to that cell.
let dragStart: TableSlot | null = null;

function onCellMouseDown(entry: TableGridCell, event: MouseEvent): void {
  dragStart = null;
  if (
    !interactive.value ||
    isPicking() ||
    peerLocked.value ||
    event.button !== 0
  )
    return;
  // Text selection inside the edited cell belongs to TipTap.
  if (selection.editingCellId.value !== null) return;
  dragStart = slotOf(entry);
  // A cell that is not being edited is not text; this keeps a drag from
  // painting a native text selection across the table.
  event.preventDefault();
}

function onCellMouseEnter(entry: TableGridCell, event: MouseEvent): void {
  if (!dragStart || selection.editingCellId.value !== null || peerLocked.value)
    return;
  if ((event.buttons & 1) === 0) {
    dragStart = null;
    return;
  }
  if (!isBlockSelected.value) editor.selectBlock(props.block.id);
  const anchor = selection.anchor.value;
  if (!anchor || anchor.row !== dragStart.row || anchor.col !== dragStart.col) {
    selection.selectCell(dragStart);
  }
  selection.extendTo(slotOf(entry));
  focusTable();
}

useEventListener(document, "mouseup", () => {
  dragStart = null;
});

// A press outside the table and its bar leaves the table. While a cell is
// edited, `useRichTextEditor` decides that and reports it through `done`.
useEventListener(document, "mousedown", (event: MouseEvent) => {
  if (!selection.anchor.value || selection.editingCellId.value !== null) return;
  const path = event.composedPath();
  if (tableRef.value && path.includes(tableRef.value)) return;
  const inBar = path.some(
    (node) =>
      node instanceof HTMLElement &&
      node.classList.contains("tpl-text-toolbar"),
  );
  if (!inBar) selection.clear();
});

// --- Keyboard ---

// The editor's document-level shortcuts delete the selected block on
// Backspace/Delete and deselect it on Escape. Keys this table handles stop
// here so they never reach them.
function onTableKeydown(event: KeyboardEvent): void {
  if (!interactive.value || event.defaultPrevented) return;
  const wasEditing = selection.editingCellId.value !== null;
  if (!wasEditing && selection.anchor.value) {
    // With cells selected, these keys would otherwise delete the whole table.
    const swallow =
      event.key === "Backspace" ||
      event.key === "Delete" ||
      (event.key === "Enter" && (legacyLocked.value || peerLocked.value));
    if (swallow) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
  }
  if (!selection.onKeydown(event)) return;
  event.preventDefault();
  event.stopPropagation();
  // Escape unmounts the cell editor, which held focus.
  if (wasEditing && selection.editingCellId.value === null) {
    void nextTick(focusTable);
  }
}

/**
 * The cell editor's Escape. ProseMirror has already called `preventDefault()`
 * on it and the cell editor stopped it, so `onTableKeydown` never sees it.
 */
function onCellEditorExit(): void {
  selection.exitEdit();
  // The cell editor held focus and unmounts.
  void nextTick(focusTable);
}

// --- Structure ---

/**
 * Applies a structural change to the stored rows. A legacy table is converted
 * first, and the change is skipped if it stays legacy, so plain-text and HTML
 * cells never mix.
 */
function changeStructure(
  change: (rows: TableRowData[], rect: CellRect) => TableRowData[],
): CellRect | null {
  const rect = selection.rect.value;
  if (!rect || !interactive.value || structureLocked.value) return null;
  if (isLegacy.value) editor.convertTableCellFormat?.(props.block.id);
  if (props.block.cellFormat !== "html") return null;
  editor.updateBlock(props.block.id, { rows: change(props.block.rows, rect) });
  focusTable();
  return rect;
}

function onInsertRow(where: "above" | "below"): void {
  changeStructure((rows, rect) =>
    insertRow(rows, where === "above" ? rect.top : rect.bottom + 1, {
      hasHeaderRow: props.block.hasHeaderRow,
    }),
  );
}

function onInsertColumn(where: "left" | "right"): void {
  changeStructure((rows, rect) =>
    insertColumn(rows, where === "left" ? rect.left : rect.right + 1),
  );
}

function onMerge(): void {
  const rect = changeStructure((rows, r) => mergeCells(rows, r));
  if (rect) selection.selectCell({ row: rect.top, col: rect.left });
}

function onSplit(): void {
  const rect = changeStructure((rows, r) => {
    const id = grid.value.slots[r.top]?.[r.left]?.cell.id;
    return id ? splitCell(rows, id) : rows;
  });
  if (rect) selection.selectCell({ row: rect.top, col: rect.left });
}

function onDeleteRows(): void {
  changeStructure((rows, rect) => deleteRows(rows, rect));
}

function onDeleteColumns(): void {
  changeStructure((rows, rect) => deleteColumns(rows, rect));
}

// A table with no rows has no cell to open the bar from, so its empty state
// offers the factory's default rows.
const canAddDefaultCells = computed(
  () => interactive.value && !structureLocked.value && !peerLocked.value,
);

function onAddDefaultCells(): void {
  if (!canAddDefaultCells.value) return;
  editor.updateBlock(props.block.id, {
    rows: createTableBlock().rows,
    cellFormat: "html",
  });
}

const barState = computed(() => {
  const rect = selection.rect.value;
  const rows = props.block.rows;
  return {
    canMerge: !!rect && canMerge(rows, rect, props.block.hasHeaderRow),
    canSplit: !!rect && canSplit(rows, rect),
    canDeleteRows: !!rect && canDeleteRows(rows, rect),
    canDeleteColumns: !!rect && canDeleteColumns(rows, rect),
  };
});
</script>

<template>
  <div class="tpl:w-full">
    <table
      v-if="hasRows"
      ref="tableRef"
      :style="tableStyle"
      class="tpl-table-editable"
      :tabindex="interactive ? -1 : undefined"
      @keydown="onTableKeydown"
    >
      <tbody>
        <tr v-for="row in displayRows" :key="row.key">
          <component
            :is="row.cellTag"
            v-for="entry in row.cells"
            :key="entry.cell.id"
            :colspan="entry.colspan > 1 ? entry.colspan : undefined"
            :rowspan="entry.rowspan > 1 ? entry.rowspan : undefined"
            class="tpl-table-cell"
            :class="{
              'tpl-table-cell--selected': isSelected(entry),
              'tpl-table-cell--interactive': interactive,
            }"
            :style="row.cellTag === 'th' ? headerCellStyle : cellStyle"
            :title="
              legacyLocked && interactive
                ? t.table.legacyConvertInDefaultLanguage
                : undefined
            "
            :data-testid="`table-cell-${entry.row}-${entry.col}`"
            @mousedown="onCellMouseDown(entry, $event)"
            @mouseenter="onCellMouseEnter(entry, $event)"
            @click="onCellClick(entry, $event)"
          >
            <TableCellEditor
              v-if="isEditing(entry)"
              :block="block"
              :cell-id="entry.cell.id"
              :toolbar-position="toolbarPosition"
              @done="selection.clear()"
              @exit="onCellEditorExit"
            />
            <span
              v-else-if="showsPlaceholder(entry)"
              class="tpl-table-placeholder"
            >
              {{ t.table.cellPlaceholder }}
            </span>
            <TableCellContent v-else :html="cellHtml(entry)" />
          </component>
        </tr>
      </tbody>
    </table>
    <div
      v-else
      class="tpl:flex tpl:items-center tpl:justify-center tpl:gap-2 tpl:rounded tpl:border tpl:border-dashed tpl:py-4 tpl:text-sm tpl:border-[var(--tpl-border)] tpl:text-[var(--tpl-text-dim)]"
    >
      <Table :size="16" />
      <span>{{ t.table.empty }}</span>
      <button
        type="button"
        class="tpl:inline-flex tpl:items-center tpl:gap-1 tpl:rounded tpl:border tpl:border-[var(--tpl-border)] tpl:bg-[var(--tpl-bg)] tpl:px-2 tpl:py-1 tpl:text-[var(--tpl-text)] tpl:disabled:cursor-not-allowed tpl:disabled:opacity-50"
        data-testid="table-add-default-cells"
        :disabled="!canAddDefaultCells"
        :title="
          structureLocked && interactive
            ? t.table.structureLockedInTranslation
            : undefined
        "
        @click="onAddDefaultCells"
      >
        <Plus :size="14" />
        {{ t.table.addDefaultCells }}
      </button>
    </div>
    <TableEditorBar
      v-if="showBar"
      :position="toolbarPosition"
      :can-merge="barState.canMerge"
      :can-split="barState.canSplit"
      :can-delete-rows="barState.canDeleteRows"
      :can-delete-columns="barState.canDeleteColumns"
      :structure-locked="structureLocked"
      @insert-row="onInsertRow"
      @insert-column="onInsertColumn"
      @merge="onMerge"
      @split="onSplit"
      @delete-rows="onDeleteRows"
      @delete-columns="onDeleteColumns"
    />
  </div>
</template>

<style scoped>
.tpl-table-editable:focus {
  outline: none;
}

.tpl-table-editable :deep(.tpl-table-cell) {
  /* base-size-relative (issue #209) — not `rem`, which couples to host html font-size */
  min-width: calc(2 * var(--tpl-base-size));
}

.tpl-table-editable :deep(.tpl-table-cell--interactive) {
  cursor: text;
}

.tpl-table-editable :deep(.tpl-table-placeholder) {
  color: var(--tpl-text-dim);
  pointer-events: none;
}

.tpl-table-editable :deep(.tpl-table-cell--selected) {
  outline: 2px solid var(--tpl-primary);
  outline-offset: -2px;
  border-radius: 1px;
}
</style>
