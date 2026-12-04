import { fillEmptyParagraphs } from "@templatical/types";
import type { RenderContext } from "./render-context";
import { convertMergeTagsToValues } from "./escape";
import { decodeStyleReferences, resolveInlineFontFamilies } from "./rich-text";
import { addOutlookLineHeight } from "./outlook-line-height";

/**
 * Stored rich text (paragraph or table cell) as email-ready HTML.
 *
 * Resolves merge tags, fills blank paragraphs the way the canvas does,
 * resolves inline font families, decodes style references, and adds the
 * Outlook line-height for the given metrics.
 */
export function renderRichTextHtml(
  html: string,
  context: RenderContext,
  metrics: { lineHeight: number; fontSizePx: number },
): string {
  return addOutlookLineHeight(
    decodeStyleReferences(
      resolveInlineFontFamilies(
        fillEmptyParagraphs(convertMergeTagsToValues(html)),
        (family) => context.resolveFontFamily(family),
      ),
    ),
    metrics,
  );
}
