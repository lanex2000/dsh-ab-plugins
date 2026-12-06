export declare const BASH_PROMPT_SECTION = "dsh-ops:tool-bash";
/** Describe the executor honestly without changing the host's OS identity. */
export declare function bashOperationDescription(platform?: string): string;
/** Cross-call guidance belongs only to a scope that can actually call OPS Bash. */
export declare function renderBashGuidance(background: boolean, platform?: string): string;
/**
 * Explain a Bash slot whose executor never resolved, instead of rendering nothing.
 * Quotes the resolution `source` and `detail` verbatim; `detail` already ends with the remedy.
 * Kept short on purpose: this text rides on every request of the session.
 * @param source - the resolution rung that failed (`missing`, `disabled`, `config`, `host`, ...).
 * @param detail - the resolution explanation, which already carries the remedy.
 * @returns the model-facing section text.
 */
export declare function renderBashUnavailable(source: string, detail: string): string;
