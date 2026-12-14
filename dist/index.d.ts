type DirectiveFn = (element: Element, ...props: any[]) => void;
type DirectiveLoader = () => Promise<{
    default: DirectiveFn;
}>;
type DirectiveRegistry = Record<string, DirectiveLoader>;
/**
 * Register directives from the generated `@onewhoknows/directives/compiled` module.
 * Merges into the active registry; safe to call more than once.
 */
export declare function registerDirectives(registry: DirectiveRegistry): void;
/**
 * Run all directives in the document on initial page load.
 * Accepts an optional registry so consumers can skip the separate
 * `registerDirectives()` call:
 *
 *   import { directives } from '@onewhoknows/directives/compiled'
 *   runDirectivesOnPageLoad(directives)
 */
export declare function runDirectivesOnPageLoad(registry?: DirectiveRegistry): Promise<void>;
/**
 * Run directives on demand for a dynamically-added root's descendants.
 * Same optional-registry convenience as `runDirectivesOnPageLoad`.
 */
export declare function runDirectivesOnDemand(root?: Document | Element, registry?: DirectiveRegistry): Promise<void>;
export {};
//# sourceMappingURL=index.d.ts.map