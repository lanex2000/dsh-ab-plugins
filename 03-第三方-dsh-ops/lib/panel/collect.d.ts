import type { PanelPaths, CollectorOptions } from './types.js';
export { PANEL_FORMAT, PANEL_DIR, PANEL_HTML, PANEL_DEFAULTS, PanelConfigError, resolvePanelConfig, panelPaths, safeSessionId } from './config.js';
export { projectEvent } from './events.js';
export { parseAppendLog, foldRecords, fitDocument } from './fold.js';
/**
 * Create the capture sink for one activation. It owns no timers and registers
 * nothing; persistence is per session and lazy, so no directory exists until the
 * first event of the first captured session arrives.
 * @param {object} [options] - `config`, `io`, `env`, `now`, `report` and `meta` seams.
 * Returns the collector for this activation.
 */
export declare function createPanelCollector(options?: CollectorOptions): Readonly<{
    config: import("./types.js").PanelConfig;
    /** Observe one committed session event; never throws, never rejects. */
    observe(session: unknown, event: unknown): void;
    /** Wait for every append scheduled for one session (or all of them). */
    flush(sessionId?: string): Promise<void>;
    /** Fold one session's append log into its JSON document. */
    merge(sessionId: string): Promise<void>;
    /** Seal one session: final fold that drops the append log. */
    close(sessionId: string): Promise<void>;
    /** Stop collection without starting a final fold. Await all issued I/O before
     * the loader reports this row disabled; retained append logs remain recoverable. */
    stop(): Promise<void>;
    /** Explicitly seal every session. Component teardown uses stop() instead. */
    dispose(): Promise<void>;
    /** The paths one captured session writes to, for callers that must report them. */
    pathsFor(sessionId: string): PanelPaths | undefined;
    /** How many sessions this activation has captured. */
    readonly size: number;
}>;
