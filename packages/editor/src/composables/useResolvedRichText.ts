import {
  fillEmptyParagraphs,
  resolveHtmlLogicMergeTagLabels,
  resolveHtmlMergeTagLabels,
  substituteHtmlMergeTagSamples,
  unwrapHtmlResolvedMergeTags,
} from "@templatical/types";
import { computed, inject, type ComputedRef } from "vue";
import {
  MERGE_TAGS_KEY,
  NO_MERGE_TAGS,
  SHOWS_RESOLVED_PREVIEW_KEY,
  USE_MERGE_TAG_SAMPLES_KEY,
} from "../keys";
import { useMergeTag } from "./useMergeTag";
import { sanitizeHtml } from "../utils/sanitizeHtml";

/**
 * Stored rich-text HTML as the canvas displays it when it is not being edited:
 * merge tags resolved for the current surface, sanitized for `v-html`, and
 * with blank lines filled. `useEditableTextBlock` uses it for paragraph and
 * title blocks.
 */
export function useResolvedRichText(html: () => string): ComputedRef<string> {
  const mergeTags = inject(MERGE_TAGS_KEY, NO_MERGE_TAGS);
  // Defaults to `false`, so any surface that doesn't opt in — the editing
  // canvas above all — keeps showing labels.
  const useSamples = inject(USE_MERGE_TAG_SAMPLES_KEY, null);
  // Defaults to `false` too: only a preview showing a resolver's answer opts in.
  const showsResolved = inject(SHOWS_RESOLVED_PREVIEW_KEY, null);
  const { syntax } = useMergeTag();

  /**
   * Data merge tags resolve to either their sample or their label. Sample mode
   * drops the `<span>` wrapper too, so the value renders as ordinary text with
   * no highlight — which is the whole point of the mode.
   *
   * Logic tags are resolved to keywords in both modes: substitution can't
   * evaluate a branch, so they stay visible as badges either way.
   */
  const withResolvedDataTags = computed(() =>
    useSamples?.value
      ? substituteHtmlMergeTagSamples(html(), mergeTags.value)
      : resolveHtmlMergeTagLabels(html(), mergeTags.value),
  );

  /**
   * Content a resolver returned: a tag the host resolved in place carries its
   * value in the attribute, and renders as that value in plain text, the way
   * Sample view renders a sample. A logic tag it evaluated leaves no badge. A
   * tag still holding a token keeps its label or badge.
   */
  const withTagsShown = computed(() =>
    showsResolved?.value
      ? unwrapHtmlResolvedMergeTags(html(), mergeTags.value, syntax)
      : resolveHtmlLogicMergeTagLabels(withResolvedDataTags.value, syntax),
  );

  // Sanitize before binding to `v-html`. TipTap-authored content is
  // already safe, but template JSON loaded from a consumer can carry
  // arbitrary HTML — including `<script>`, `<img onerror>`, or
  // `javascript:` anchors that would otherwise execute when the block
  // renders in the canvas.
  //
  // Blank lines are filled for display only, with the renderer's own helper,
  // so a blank line is one line tall here, in the edit surface and in the
  // email. The stored content keeps TipTap's `<p></p>`.
  return computed(() => fillEmptyParagraphs(sanitizeHtml(withTagsShown.value)));
}
