/**
 * Activation-scoped scheduling for spill retention.
 *
 * `spill-retention.ts` owns the pure, testable pass; this module owns when a
 * pass runs. A component activation runs one bounded pass immediately, an
 * unref'ed interval (default six hours) runs later ones, and every
 * {@link SPILL_SETTLEMENTS_PER_SWEEP} settled commands queue one more. Several
 * preset rows mount the same assembly, so the process-wide runtime is shared
 * through a refcount and stopped by the last disposer.
 *
 * Timers are unref'ed: retention must never keep a host process alive, and a
 * failed pass is reported and otherwise ignored rather than failing the host.
 *
 * @module dsh-ops/shells/spill-retention-runtime
 */
import { type SpillLedger } from './spill-ledger.js';
import { type SpillFilesystem, type SpillReport, type SpillRetentionConfig } from './spill-retention.js';
/** Construction seams for a runtime instance. */
export interface SpillRuntimeOptions {
    ledger?: SpillLedger;
    report?: (message: string) => void;
    now?: () => number;
    tmpdir?: string;
    fs?: SpillFilesystem;
    platform?: NodeJS.Platform;
    uid?: number;
    intervalMs?: number;
    settlementsPerSweep?: number;
    maxFilesPerPass?: number;
}
/** One activation-scoped retention runtime. */
export interface SpillRuntime {
    /** Run one bounded pass now and return its report. */
    runPass(): SpillReport | undefined;
    /** Count one settlement; every configured number triggers one bounded pass. */
    noteSettled(): void;
    /** Stop the timer and the pending activation pass. */
    dispose(): void;
}
/**
 * Build one runtime: an activation pass, a bounded interval, and a pass every
 * N settlements. Timers are unref'ed so retention never keeps a host alive.
 * @param config - the resolved retention configuration.
 * @param options - seams and schedule overrides.
 * @returns the runtime handle.
 */
export declare function createSpillRetentionRuntime(config: SpillRetentionConfig, options?: SpillRuntimeOptions): SpillRuntime;
/**
 * Mount the process-wide runtime for one component row. Several rows (the four
 * presets mount the same assembly) share one timer through a refcount.
 * Automatic passes are off when the operator disabled them or chose report-only.
 * @param config - the resolved retention configuration.
 * @param options - seams and schedule overrides.
 * @returns the disposer; the last disposer stops the shared runtime.
 */
export declare function mountSpillRetention(config: SpillRetentionConfig, options?: SpillRuntimeOptions): () => void;
/**
 * Tell the mounted runtime that one command settlement happened.
 * Called from the settlement point; a no-op while no component is active.
 * @returns nothing.
 */
export declare function noteSpillSettled(): void;
