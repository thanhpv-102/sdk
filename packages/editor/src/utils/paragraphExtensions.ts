import type { Ref } from "vue";
import type {
  MergeTagContext,
  UseRichTextEditorOptions,
} from "../composables/useRichTextEditor";
import { withLinkColor } from "./linkColorExtension";
import { inlineFontFallbackExtension } from "./inlineFontFallbackExtension";

export interface ParagraphExtensionOptions {
  /** Alignment that is left unwritten; read when the editor is built and on every render. */
  defaultAlignment: () => "left" | "center" | "right";
  /** Expands a stored font family to its full fallback stack for display. */
  resolveFontFamily: (family: string) => string;
  /** Mount target for the merge-tag suggestion popup (`usePopoverRoot()`). */
  popoverRoot: Ref<HTMLElement | null>;
}

/**
 * Loads TipTap and builds the extension list for paragraph-style rich text.
 * Every TipTap import is dynamic, so TipTap stays out of the eager bundle.
 */
export async function loadParagraphExtensions(
  {
    mergeTags,
    syntax,
    triggerChar,
    autocompleteEnabled,
    suggestionEmptyText,
  }: MergeTagContext,
  opts: ParagraphExtensionOptions,
): ReturnType<UseRichTextEditorOptions["loadExtensions"]> {
  const [
    { Editor: TiptapEditor, EditorContent: EC },
    { default: StarterKit },
    { default: LinkExt },
    { default: UnderlineExt },
    { default: SubscriptExt },
    { default: SuperscriptExt },
    { default: TextAlign },
    { TextStyle },
    { default: Color },
    { default: FontFamily },
    { default: Highlight },
    {
      MergeTagNode,
      MergeTagSuggestion,
      LogicMergeTagNode,
      FontSize,
      LineHeight,
      LetterSpacing,
      LineBoundaryKeys,
      SelectAllText,
    },
  ] = await Promise.all([
    import("@tiptap/vue-3"),
    import("@tiptap/starter-kit"),
    import("@tiptap/extension-link"),
    import("@tiptap/extension-underline"),
    import("@tiptap/extension-subscript"),
    import("@tiptap/extension-superscript"),
    import("@tiptap/extension-text-align"),
    import("@tiptap/extension-text-style"),
    import("@tiptap/extension-color"),
    import("@tiptap/extension-font-family"),
    import("@tiptap/extension-highlight"),
    import("../extensions"),
  ]);

  return {
    TiptapEditor,
    EC,
    extensions: [
      StarterKit.configure({
        heading: false,
        codeBlock: false,
        blockquote: false,
        horizontalRule: false,
        // StarterKit bundles @tiptap/extension-link (openOnClick: true).
        // Disable it so the LinkExt below (openOnClick: false) is the only
        // link extension — otherwise clicking a link while editing opens it.
        link: false,
        // StarterKit also bundles @tiptap/extension-underline; the editor
        // registers its own UnderlineExt below, so disable StarterKit's copy
        // to avoid a duplicate `underline` extension (and its console warning).
        underline: false,
      }),
      UnderlineExt,
      SubscriptExt,
      SuperscriptExt,
      withLinkColor(LinkExt).configure({
        openOnClick: false,
        HTMLAttributes: {
          target: "_blank",
          rel: "noopener noreferrer",
        },
      }),
      TextAlign.extend({
        addOptions() {
          return {
            ...this.parent!(),
            types: ["paragraph"],
            defaultAlignment: opts.defaultAlignment(),
          };
        },
        addGlobalAttributes() {
          return [
            {
              types: this.options.types,
              attributes: {
                textAlign: {
                  // Absence inherits the localized direction, even after a switch.
                  default: null,
                  parseHTML: (element) =>
                    this.options.alignments.includes(element.style.textAlign)
                      ? element.style.textAlign
                      : null,
                  renderHTML: (attributes) =>
                    attributes.textAlign !== opts.defaultAlignment() &&
                    this.options.alignments.includes(attributes.textAlign)
                      ? { style: `text-align: ${attributes.textAlign}` }
                      : {},
                },
              },
            },
          ];
        },
      }),
      TextStyle,
      Color,
      FontFamily,
      inlineFontFallbackExtension(opts.resolveFontFamily),
      Highlight.configure({ multicolor: true }),
      FontSize,
      LineHeight,
      LetterSpacing,
      // The getter, not `mergeTags.value`: a snapshot here would pin the
      // extension to the list as it stood when this block opened.
      MergeTagNode.configure({ mergeTags: () => mergeTags.value, syntax }),
      LogicMergeTagNode.configure({ syntax }),
      LineBoundaryKeys,
      SelectAllText,
      // Registration is decided here, when the block opens for editing, so a
      // list that goes from empty to populated enables type-ahead for the
      // next block opened rather than this one. Deliberate: registering
      // unconditionally would show the suggestion popup to consumers who
      // configured no tags at all.
      ...(autocompleteEnabled && triggerChar && mergeTags.value.length > 0
        ? [
            MergeTagSuggestion.configure({
              mergeTags: () => mergeTags.value,
              char: triggerChar,
              emptyText: suggestionEmptyText,
              popoverRoot: opts.popoverRoot,
            }),
          ]
        : []),
    ],
  };
}
