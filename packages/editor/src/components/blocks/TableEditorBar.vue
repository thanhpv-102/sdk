<script setup lang="ts">
import ToolbarIconButton from "../toolbar/ToolbarIconButton.vue";
import ToolbarSeparator from "../toolbar/ToolbarSeparator.vue";
import { useI18n } from "../../composables";
import { usePopoverRoot } from "../../composables/usePopoverRoot";
import {
  ArrowDownToLine,
  ArrowLeftToLine,
  ArrowRightToLine,
  ArrowUpToLine,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
} from "@lucide/vue";
import { inject } from "vue";
import { THEME_STYLES_KEY, UI_THEME_KEY } from "../../keys";

// Presentational: the parent table computes what each action may do and
// applies the emitted action itself.
defineProps<{
  position: { top: number; left: number };
  canMerge: boolean;
  canSplit: boolean;
  canDeleteRows: boolean;
  canDeleteColumns: boolean;
  // True in a translated locale, where insert, delete, merge and split are
  // structural changes that only the default language may make.
  structureLocked: boolean;
}>();

const emit = defineEmits<{
  (e: "insertRow", where: "above" | "below"): void;
  (e: "insertColumn", where: "left" | "right"): void;
  (e: "merge"): void;
  (e: "split"): void;
  (e: "deleteRows"): void;
  (e: "deleteColumns"): void;
}>();

const themeStyles = inject(THEME_STYLES_KEY, null);
const tplUiTheme = inject(UI_THEME_KEY, null);
const popoverRoot = usePopoverRoot();
const { t } = useI18n();
</script>

<template>
  <Teleport v-if="popoverRoot" :to="popoverRoot">
    <div
      :data-tpl-theme="tplUiTheme"
      role="toolbar"
      :aria-label="t.table.editorBar"
      :title="
        structureLocked ? t.table.structureLockedInTranslation : undefined
      "
      class="tpl tpl-text-toolbar tpl:absolute tpl:flex tpl:gap-1 tpl:rounded-lg tpl:border tpl:border-[var(--tpl-border)] tpl:bg-[var(--tpl-bg)] tpl:px-3 tpl:py-2 tpl:shadow-[var(--tpl-shadow-lg)]"
      :style="{
        ...themeStyles,
        top: `${position.top}px`,
        left: `${position.left}px`,
        transform: 'translateY(-100%)',
      }"
    >
      <fieldset
        :disabled="structureLocked"
        :inert="structureLocked"
        class="tpl:contents"
      >
        <ToolbarIconButton
          :icon="ArrowUpToLine"
          :label="t.table.insertRowAbove"
          data-testid="table-bar-insert-row-above"
          @click="emit('insertRow', 'above')"
        />
        <ToolbarIconButton
          :icon="ArrowDownToLine"
          :label="t.table.insertRowBelow"
          data-testid="table-bar-insert-row-below"
          @click="emit('insertRow', 'below')"
        />
        <ToolbarIconButton
          :icon="ArrowLeftToLine"
          :label="t.table.insertColumnLeft"
          data-testid="table-bar-insert-column-left"
          @click="emit('insertColumn', 'left')"
        />
        <ToolbarIconButton
          :icon="ArrowRightToLine"
          :label="t.table.insertColumnRight"
          data-testid="table-bar-insert-column-right"
          @click="emit('insertColumn', 'right')"
        />
        <ToolbarSeparator />
        <ToolbarIconButton
          :icon="TableCellsMerge"
          :label="t.table.mergeCells"
          :disabled="!canMerge"
          data-testid="table-bar-merge"
          @click="emit('merge')"
        />
        <ToolbarIconButton
          :icon="TableCellsSplit"
          :label="t.table.splitCell"
          :disabled="!canSplit"
          data-testid="table-bar-split"
          @click="emit('split')"
        />
        <ToolbarSeparator />
        <ToolbarIconButton
          :icon="Trash2"
          :label="t.table.deleteRow"
          :disabled="!canDeleteRows"
          data-testid="table-bar-delete-rows"
          @click="emit('deleteRows')"
        />
        <ToolbarIconButton
          :icon="Trash2"
          :label="t.table.deleteColumn"
          :disabled="!canDeleteColumns"
          data-testid="table-bar-delete-columns"
          @click="emit('deleteColumns')"
        />
      </fieldset>
    </div>
  </Teleport>
</template>
