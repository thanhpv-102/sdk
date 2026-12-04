import { useElementBounding } from "@vueuse/core";
import { computed, inject, ref, watch, type ComputedRef, type Ref } from "vue";
import { READ_ONLY_SURFACE_KEY } from "../keys";
import { usePopoverPosition } from "./usePopoverPosition";
import { useResolvedRichText } from "./useResolvedRichText";

export interface UseEditableTextBlockReturn {
  isEditing: Ref<boolean>;
  blockRef: Ref<HTMLElement | null>;
  toolbarPosition: ComputedRef<{ top: number; left: number }>;
  resolvedContent: ComputedRef<string>;
  handleDoubleClick: () => void;
  handleEditorDone: () => void;
}

export function useEditableTextBlock(
  blockContent: () => string,
): UseEditableTextBlockReturn {
  const readOnly = inject(READ_ONLY_SURFACE_KEY, null);
  const resolvedContent = useResolvedRichText(blockContent);

  const isEditing = ref(false);
  watch(
    () => readOnly?.value,
    (value) => {
      if (value) isEditing.value = false;
    },
  );
  const blockRef = ref<HTMLElement | null>(null);
  const { top: boundingTop, left: boundingLeft } = useElementBounding(blockRef);
  // The floating toolbar teleports into the popover root and positions itself
  // `absolute`; convert the block's viewport rect to popover-root-local coords
  // so a transformed ancestor of the editor doesn't offset it. Recomputes with
  // `boundingTop/Left` (which track scroll/resize), re-reading the root each
  // time so the toolbar stays glued to the block. See usePopoverPosition.
  const { toLocal } = usePopoverPosition();
  const toolbarPosition = computed(() =>
    toLocal({ top: boundingTop.value - 8, left: boundingLeft.value }),
  );

  function handleDoubleClick(): void {
    if (readOnly?.value) return;
    isEditing.value = true;
  }

  function handleEditorDone(): void {
    isEditing.value = false;
  }

  return {
    isEditing,
    blockRef,
    toolbarPosition,
    resolvedContent,
    handleDoubleClick,
    handleEditorDone,
  };
}
