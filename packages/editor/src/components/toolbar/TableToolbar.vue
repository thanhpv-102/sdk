<script setup lang="ts">
import FieldRow from "./FieldRow.vue";
import ColorPicker from "../ColorPicker.vue";
import SlidingPillSelect from "../SlidingPillSelect.vue";
import ToggleSwitch from "../ToggleSwitch.vue";
import { useI18n } from "../../composables/useI18n";
import {
  inputClass,
  inputGroupInputClass,
  inputSuffixClass,
  DEFAULT_TABLE_ROW_BG,
} from "../../constants/styleConstants";
import type { TableBlock } from "@templatical/types";
import { AlignCenter, AlignLeft, AlignRight } from "@lucide/vue";
import { fontSelectValue } from "../../utils/withCurrentFont";

defineProps<{
  block: TableBlock;
  fontFamilies: Array<{ value: string; label: string }>;
}>();

const emit = defineEmits<{
  (e: "update", updates: Partial<TableBlock>): void;
}>();

const { t } = useI18n();

function updateField(field: string, value: unknown): void {
  emit("update", { [field]: value } as Partial<TableBlock>);
}
</script>

<template>
  <FieldRow class="tpl:mb-3.5" path="hasHeaderRow" :label="t.table.hasHeaderRow"
    ><template #label-actions="{ controlId }"
      ><ToggleSwitch
        :control-id="controlId"
        hide-label
        class="tpl:text-xs tpl:font-medium tpl:text-[var(--tpl-text-muted)]"
        :model-value="block.hasHeaderRow"
        :label="t.table.hasHeaderRow"
        @update:model-value="updateField('hasHeaderRow', $event)" /></template
  ></FieldRow>
  <FieldRow
    :label="t.table.headerBackgroundColor"
    v-if="block.hasHeaderRow"
    class="tpl:mb-3.5"
    path="headerBackgroundColor"
  >
    <ColorPicker
      :model-value="block.headerBackgroundColor ?? ''"
      :seed-color="DEFAULT_TABLE_ROW_BG"
      :placeholder="t.table.noHeaderBg"
      @update:model-value="updateField('headerBackgroundColor', $event || null)"
    />
  </FieldRow>
  <FieldRow :label="t.table.borderColor" class="tpl:mb-3.5" path="borderColor">
    <ColorPicker
      :model-value="block.borderColor"
      @update:model-value="updateField('borderColor', $event)"
    />
  </FieldRow>
  <FieldRow :label="t.table.borderWidth" class="tpl:mb-3.5" path="borderWidth">
    <div class="tpl:flex tpl:items-stretch">
      <input
        type="number"
        :class="inputGroupInputClass"
        :value="block.borderWidth"
        min="0"
        max="10"
        @input="
          updateField(
            'borderWidth',
            Number(($event.target as HTMLInputElement).value),
          )
        "
      />
      <span :class="inputSuffixClass">px</span>
    </div>
  </FieldRow>
  <FieldRow :label="t.table.cellPadding" class="tpl:mb-3.5" path="cellPadding">
    <div class="tpl:flex tpl:items-stretch">
      <input
        type="number"
        :class="inputGroupInputClass"
        :value="block.cellPadding"
        min="0"
        max="30"
        @input="
          updateField(
            'cellPadding',
            Number(($event.target as HTMLInputElement).value),
          )
        "
      />
      <span :class="inputSuffixClass">px</span>
    </div>
  </FieldRow>
  <FieldRow :label="t.table.fontFamily" class="tpl:mb-3.5" path="fontFamily">
    <select
      :class="inputClass"
      :value="fontSelectValue(block.fontFamily)"
      @change="
        updateField(
          'fontFamily',
          ($event.target as HTMLSelectElement).value || undefined,
        )
      "
    >
      <option value="">{{ t.title.inheritFont }}</option>
      <option
        v-for="font in fontFamilies"
        :key="font.value"
        :value="font.value"
      >
        {{ font.label }}
      </option>
    </select>
  </FieldRow>
  <FieldRow :label="t.table.fontSize" class="tpl:mb-3.5" path="fontSize">
    <div class="tpl:flex tpl:items-stretch">
      <input
        type="number"
        :class="inputGroupInputClass"
        :value="block.fontSize"
        min="10"
        max="32"
        @input="
          updateField(
            'fontSize',
            Number(($event.target as HTMLInputElement).value),
          )
        "
      />
      <span :class="inputSuffixClass">px</span>
    </div>
  </FieldRow>
  <FieldRow :label="t.table.color" class="tpl:mb-3.5" path="color">
    <ColorPicker
      :model-value="block.color ?? ''"
      @update:model-value="updateField('color', $event || undefined)"
    />
  </FieldRow>
  <FieldRow :label="t.table.textAlign" class="tpl:mb-3.5" path="textAlign">
    <SlidingPillSelect
      :options="[
        { value: 'left', label: t.title.alignLeft, icon: AlignLeft },
        { value: 'center', label: t.title.alignCenter, icon: AlignCenter },
        { value: 'right', label: t.title.alignRight, icon: AlignRight },
      ]"
      :model-value="block.textAlign"
      @update:model-value="updateField('textAlign', $event)"
    />
  </FieldRow>
</template>
