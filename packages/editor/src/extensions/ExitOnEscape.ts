import { Extension } from "@tiptap/core";

export interface ExitOnEscapeOptions {
  /** Called when Escape reaches this extension's shortcut. */
  onEscape: () => void;
}

/**
 * Escape leaves the editor through `onEscape`.
 *
 * The priority sits below the default (100) that `MergeTagSuggestion` uses,
 * so TipTap orders the suggestion plugin's key handler first. While the
 * suggestion popup is open it consumes Escape to close the popup, and this
 * shortcut does not run.
 */
export const ExitOnEscape = Extension.create<ExitOnEscapeOptions>({
  name: "exitOnEscape",

  priority: 50,

  addOptions() {
    return { onEscape: () => {} };
  },

  addKeyboardShortcuts() {
    return {
      Escape: () => {
        this.options.onEscape();
        return true;
      },
    };
  },
});
