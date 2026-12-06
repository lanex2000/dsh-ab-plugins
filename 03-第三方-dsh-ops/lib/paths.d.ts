/**
 * Package-wide locations: the installed package root and the DSH home.
 *
 * @module dsh-ops/paths
 */
/** Package root (`lib/`'s parent). */
export declare const PACKAGE_ROOT: string;
/**
 * The DSH home directory this deployment uses.
 * @param {NodeJS.ProcessEnv} [env] - the environment to read.
 * @returns {string} the absolute DSH home.
 */
export declare function dshHome(env?: NodeJS.ProcessEnv): string;
/**
 * The optional index cache directory under the DSH home.
 *
 * The host creates it with mode `0700` only when the operator enabled index
 * caching; the worker treats the resulting `cache_dir` as a hint and walks when
 * the field is absent.
 * @param {string} [home] - the DSH home; defaults to {@link dshHome}.
 * @returns {string} the absolute cache directory path.
 */
export declare function indexCachePath(home?: string): string;
