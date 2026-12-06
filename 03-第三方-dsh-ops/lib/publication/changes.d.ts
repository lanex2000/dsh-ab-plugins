/** One-shot attribution captured at dispatch entry, before arbitrary event listeners run. */
import type { Context } from '../adapter/dsh/types.js';
export declare function toolChangeScopes(): readonly object[] | undefined;
export declare function withToolChange<T>(scopes: readonly object[], action: () => T): T;
/**
 * Every dispatch has its own args array; nested unwrapped mutations receive no
 * attribution.
 *
 * `origin` tells the caller who spoke: `'host'` when the host named a scope in its
 * payload, `'local'` when this package's own {@link withToolChange} window supplied
 * it, and `undefined` when nobody did. The distinction matters because a local
 * declaration is authoritative — the package knows it changed something unrelated to
 * any tracked session — while an unrecognized host scope is host state this row has
 * not admitted yet and must be treated conservatively.
 */
export declare function onToolChange(ctx: Context, callback: (scopes?: readonly object[], origin?: 'host' | 'local') => void): void;
