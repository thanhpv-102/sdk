/**
 * `mjml` ships no type declarations, and this package typechecks its own
 * `src/__tests__` tree (`tsconfig.json` has `include: ["src"]`), so the tests
 * that compile imported templates need one or `tsc --noEmit` fails with
 * TS7016.
 *
 * Narrowed to the members those tests read. `mjml2html` returns a Promise in
 * v5, and the declaration says so, so an un-awaited call fails to typecheck.
 */
declare module "mjml" {
  interface MjmlCompileOptions {
    validationLevel?: "strict" | "soft" | "skip";
  }

  interface MjmlCompileResult {
    html: string;
    errors: unknown[];
  }

  export default function mjml2html(
    mjml: string,
    options?: MjmlCompileOptions,
  ): Promise<MjmlCompileResult>;
}
