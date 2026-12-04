<script setup lang="ts">
import { useRichTextEditor } from "../../composables/useRichTextEditor";
import { usePopoverRoot } from "../../composables/usePopoverRoot";
import {
  resolveContentDirection,
  type ParagraphBlock as ParagraphBlockType,
} from "@templatical/types";
import { computed, inject } from "vue";
import { useLocalizedDisplay } from "../../composables/useLocalizedDisplay";
import { EDITOR_KEY, FONTS_MANAGER_KEY, requireInject } from "../../keys";
import ParagraphToolbar from "./ParagraphToolbar.vue";
import RichTextLinkDialog from "./RichTextLinkDialog.vue";
import RichTextEditorContent from "./RichTextEditorContent.vue";
import { loadParagraphExtensions } from "../../utils/paragraphExtensions";

const props = defineProps<{
  block: ParagraphBlockType;
  toolbarPosition: { top: number; left: number };
}>();

const emit = defineEmits<{
  (e: "done"): void;
}>();

const popoverRoot = usePopoverRoot();
const emailEditor = inject(EDITOR_KEY, null);
const fontsManager = requireInject(FONTS_MANAGER_KEY, "ParagraphEditor");
const localized = emailEditor?.content
  ? useLocalizedDisplay(emailEditor)
  : null;
const defaultAlignment = computed(() =>
  resolveContentDirection(localized?.settings.value ?? { locale: "en" }) ===
  "rtl"
    ? "right"
    : "left",
);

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
  blockContent: () => props.block.content,
  onDone: () => emit("done"),
  editorName: "ParagraphEditor",
  loadExtensions: (ctx) =>
    loadParagraphExtensions(ctx, {
      defaultAlignment: () => defaultAlignment.value,
      resolveFontFamily: fontsManager.resolveFontFamily,
      popoverRoot,
    }),
});
</script>

<template>
  <div class="tpl-text-editor-wrapper tpl:relative">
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
