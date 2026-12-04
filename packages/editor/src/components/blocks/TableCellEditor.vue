<script setup lang="ts">
import { useRichTextEditor } from "../../composables/useRichTextEditor";
import { usePopoverRoot } from "../../composables/usePopoverRoot";
import {
  plainTextToRichText,
  type TableBlock as TableBlockType,
  type TableRowData,
} from "@templatical/types";
import { ref } from "vue";
import { EDITOR_KEY, FONTS_MANAGER_KEY, requireInject } from "../../keys";
import ParagraphToolbar from "./ParagraphToolbar.vue";
import RichTextLinkDialog from "./RichTextLinkDialog.vue";
import RichTextEditorContent from "./RichTextEditorContent.vue";
import { loadParagraphExtensions } from "../../utils/paragraphExtensions";

const props = defineProps<{
  block: TableBlockType;
  cellId: string;
  toolbarPosition: { top: number; left: number };
}>();

const emit = defineEmits<{
  (e: "done"): void;
  /** Escape left the editor; the cell stays selected. */
  (e: "exit"): void;
}>();

const popoverRoot = usePopoverRoot();
const emailEditor = requireInject(EDITOR_KEY, "TableCellEditor");
const fontsManager = requireInject(FONTS_MANAGER_KEY, "TableCellEditor");
const wrapperRef = ref<HTMLElement | null>(null);

/**
 * The cell's HTML. A legacy plain-text cell is read through the same
 * conversion `convertTableCellFormat` applies, so the editor starts from the
 * HTML the first write stores.
 */
function cellContent(): string {
  for (const row of props.block.rows) {
    for (const cell of row.cells) {
      if (cell.id !== props.cellId) continue;
      const content = cell.content ?? "";
      return props.block.cellFormat === "html"
        ? content
        : plainTextToRichText(content);
    }
  }
  return "";
}

function withCellContent(rows: TableRowData[], html: string): TableRowData[] {
  return rows.map((row) =>
    row.cells.some((cell) => cell.id === props.cellId)
      ? {
          ...row,
          cells: row.cells.map((cell) =>
            cell.id === props.cellId ? { ...cell, content: html } : cell,
          ),
        }
      : row,
  );
}

function writeContent(html: string): void {
  // The conversion is its own undo step and runs once: afterwards the stored
  // block reads `cellFormat: "html"` and `props.block.rows` holds the
  // converted cells.
  if (props.block.cellFormat !== "html") {
    emailEditor.convertTableCellFormat?.(props.block.id);
    // A refused conversion (for example in a translated locale) leaves the
    // table plain text, where HTML would render as literal tags.
    if (props.block.cellFormat !== "html") return;
  }
  emailEditor.updateBlock(props.block.id, {
    rows: withCellContent(props.block.rows, html),
  });
}

/** Another cell of this table is part of the editing surface, not outside it. */
function isInsideEditingSurface(target: HTMLElement): boolean {
  const table = wrapperRef.value?.closest(".tpl-table-editable");
  const cell = target.closest(".tpl-table-cell");
  return !!table && !!cell && table.contains(cell);
}

const {
  editor,
  EditorContent,
  isLoading,
  isEditable,
  initError,
  retry,
  showLinkDialog,
  linkUrl,
  linkColor,
  linkDialogRef,
  canRequestMergeTag,
  canInsertLogicTag,
  openLinkDialog,
  insertLink,
  removeLink,
  closeLinkDialog,
  handleLinkKeydown,
  handleAddMergeTag,
  handleAddLogicTag,
} = useRichTextEditor({
  blockId: () => props.block.id,
  blockContent: cellContent,
  writeContent,
  isInsideEditingSurface,
  onDone: () => emit("done"),
  editorName: "TableCellEditor",
  loadExtensions: async (ctx) => {
    const [loaded, { ExitOnEscape }] = await Promise.all([
      loadParagraphExtensions(ctx, {
        // The cell inherits the table's alignment, so that one stays unwritten.
        defaultAlignment: () => props.block.textAlign,
        resolveFontFamily: fontsManager.resolveFontFamily,
        popoverRoot,
      }),
      import("../../extensions"),
    ]);
    return {
      ...loaded,
      extensions: [
        ...loaded.extensions,
        ExitOnEscape.configure({
          onEscape: () => {
            escapeLeavesEditor = true;
          },
        }),
      ],
    };
  },
});

/**
 * Set by the `ExitOnEscape` shortcut during the keydown it handles, and read
 * when that keydown bubbles out of the editor to {@link onKeydown}.
 */
let escapeLeavesEditor = false;

/**
 * ProseMirror calls `preventDefault()` on every Escape, so the table cannot
 * tell from the event whether the cell's editor or its suggestion popup used
 * it. This handler decides: Escape that the suggestion popup closed keeps the
 * cell editing, and Escape that reached `ExitOnEscape` emits `exit`. Neither
 * propagates, so the document-level Escape never deselects the table block.
 */
function onKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") return;
  const leaves = escapeLeavesEditor;
  escapeLeavesEditor = false;
  // An Escape ProseMirror did not see (focus outside its view) bubbles on to
  // the table, which leaves edit mode itself.
  if (!event.defaultPrevented) return;
  event.stopPropagation();
  if (leaves) emit("exit");
}
</script>

<template>
  <div
    ref="wrapperRef"
    class="tpl-text-editor-wrapper tpl:relative"
    @keydown="onKeydown"
  >
    <ParagraphToolbar
      :editor="editor"
      :toolbar-position="toolbarPosition"
      :is-loading="isLoading"
      :is-editable="isEditable"
      :can-request-merge-tag="canRequestMergeTag"
      :can-insert-logic-tag="canInsertLogicTag"
      @open-link-dialog="openLinkDialog"
      @add-merge-tag="handleAddMergeTag"
      @add-logic-tag="handleAddLogicTag"
    />

    <RichTextEditorContent
      :editor="editor"
      :editor-content="EditorContent"
      :is-loading="isLoading"
      :init-error="initError"
      @retry="retry"
    />

    <RichTextLinkDialog
      :visible="showLinkDialog"
      :is-editing-link="editor?.isActive('link') ?? false"
      v-model:dialog-ref="linkDialogRef"
      v-model:link-url="linkUrl"
      v-model:link-color="linkColor"
      @close="closeLinkDialog"
      @insert="insertLink"
      @remove="removeLink"
      @keydown="handleLinkKeydown"
    />
  </div>
</template>
