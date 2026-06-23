// Ambient typing for CSS-module imports used by the panels in this directory.
//
// Vite supplies these types via `vite/client`, but the app shell that wires up
// `vite-env.d.ts` is built in parallel. Declaring them here keeps the panel
// modules self-contained and compilable on their own. The declaration is
// structurally identical to Vite's, so it's a no-op once the shared reference
// lands (TypeScript merges identical ambient module declarations).
declare module '*.module.css' {
  const classes: { readonly [key: string]: string };
  export default classes;
}
