/**
 * TypeScript 7.1 RC project boundary for Vue single-file component imports.
 *
 * The RC project type-checks ordinary .ts/.tsx sources but does not parse
 * .vue files. This declaration lets those sources refer to SFC modules.
 * It intentionally does not claim component-specific prop or template
 * types; the separate vue-tsc project remains responsible for that full
 * validation. Keep this shim local to the experimental checker.
 */
declare module '*.vue' {
  import type { DefineComponent } from 'vue';
  const component: DefineComponent;
  export default component;
}
