import { defineConfig } from "tsup";

/**
 * Bundles the headless runner into a single executable.
 *
 * Bundling (rather than shipping raw TypeScript) is what resolves the `@/`
 * path aliases the shared engine uses, so the CLI can reuse `lib/testing/*`
 * unchanged instead of maintaining a parallel copy.
 */
export default defineConfig({
  entry: { "contract-tester": "bin/contract-tester.ts" },
  outDir: "packages/cli/dist",
  format: ["esm"],
  target: "node20",
  platform: "node",
  clean: true,
  // Bundle dependencies too. It makes the CLI a standalone artifact for CI, and
  // avoids ESM resolution failures from CJS-style deep imports such as
  // `ajv/dist/2019`, which Node cannot resolve without a file extension.
  // Everything except undici: `noExternal` wins over `external`, so the
  // exclusion has to live in the pattern itself. undici's CommonJS internals
  // `require()` node builtins, which cannot be inlined into an ESM bundle, so
  // it stays a real dependency of the published package.
  noExternal: [/^(?!undici(\/|$)).*/],
  external: ["undici"],
  // The shebang comes from bin/contract-tester.ts; adding a banner duplicates it.
});
