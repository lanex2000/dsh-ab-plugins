import type { PanelConfig, PanelPaths } from './types.js';
/** Document format tag; a reader must reject a tag it does not know. */
export declare const PANEL_FORMAT = "dsh-ops/panel-capture@1";
/** Directory below the session working directory that holds both panel files. */
export declare const PANEL_DIR: string;
/** The viewer file name inside {@link PANEL_DIR}. */
export declare const PANEL_HTML = "panel.html";
/** Recognised row keys and their defaults; `capture` is the user-facing switch. */
export declare const PANEL_DEFAULTS: PanelConfig;
/** Error raised for a panel configuration value this component cannot honour. */
export declare class PanelConfigError extends Error {
    /** @param {string} message - what is wrong and what is accepted. */
    constructor(message: string);
}
/** Validate one row's config, applying every default; unknown or out-of-range values fail loud. */
export declare function resolvePanelConfig(options?: unknown): PanelConfig;
/**
 * A session id is used as a file name, so only a conservative character set is
 * accepted: an id this plugin cannot name safely is a session it does not capture.
 * @param {unknown} value - the candidate id.
 * @returns {string|undefined} the id, or undefined when it cannot be a file name.
 */
export declare function safeSessionId(value: unknown): string | undefined;
/**
 * Resolve the three panel paths for one session, or refuse.
 * @returns {{dir: string, data: string, wal: string, html: string, sessionId: string}|undefined} the paths.
 */
export declare function panelPaths(cwd: unknown, sessionId: unknown, options?: {
    env?: NodeJS.ProcessEnv;
}): PanelPaths | undefined;
