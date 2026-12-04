<script setup lang="ts">
import { useResolvedRichText } from "../../composables/useResolvedRichText";
import { FONTS_MANAGER_KEY, requireInject } from "../../keys";
import { vInlineFontFallbacks } from "../../utils/inlineFontFallbacks";

// One table cell that is not being edited. The parent passes stored rich-text
// HTML; a legacy plain-text cell arrives already converted to HTML.
const props = defineProps<{
  html: string;
}>();

const fontsManager = requireInject(FONTS_MANAGER_KEY, "TableCellContent");
const resolvedContent = useResolvedRichText(() => props.html);
</script>

<template>
  <!-- eslint-disable vue/no-v-html -->
  <div
    v-inline-font-fallbacks="fontsManager.resolveFontFamily"
    class="tpl-text-content tpl:outline-none"
    v-html="resolvedContent"
  />
  <!-- eslint-enable vue/no-v-html -->
</template>
