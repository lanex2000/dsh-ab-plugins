/**
 * The ownership ledger for host-created spill files.
 *
 * The host's `subprocess-local` provider keeps its complete-output spill files
 * "until external cleanup" and never unlinks them itself (the only unlink is
 * the provider discarding its own stream above the 64 MiB cap). It also has no
 * configuration surface that would let this plugin choose the directory, so the
 * only proof of ownership this plugin can ever have is the `spillPath` it
 * reads back at the settlement of a call it made.
 *
 * This module stores exactly those paths. It appends one JSON line per settled
 * stream to `$DSH_HOME/ops-spill-ledger.jsonl` (mode 0600), removes duplicate
 * paths on load and keeps only the most recent {@link MAX_SPILL_LEDGER_ENTRIES}
 * entries. A write failure never fails the command that produced the spill: the
 * entry stays in memory and the degradation is reported once, so a read-only or
 * revoked `DSH_HOME` degrades retention to a per-process report instead of
 * changing command results.
 *
 * The ledger is not a deletion list on its own. `spill-retention.ts` re-checks
 * every entry against the host's directory and file shape before it deletes
 * anything, and never touches a file that is not listed here.
 *
 * @module dsh-ops/shells/spill-ledger
 */
/** File name of the ledger inside `DSH_HOME`. */
export declare const SPILL_LEDGER_FILE = "ops-spill-ledger.jsonl";
/** Maximum entries kept after load and after every append. */
export declare const MAX_SPILL_LEDGER_ENTRIES = 4096;
/** One spill file this plugin's own settlement produced. */
export interface SpillLedgerEntry {
    /** Absolute path the host reported as `spillPath`. */
    path: string;
    /** Stream length in bytes at settlement; what the retained file is expected to hold. */
    bytes: number;
    /** Recording process id, matching the pid embedded in the host's file name. */
    pid: number;
    /** Session whose call produced the stream, when the caller had one. */
    sessionId?: string;
    /** Epoch milliseconds of the settlement that recorded the entry. */
    recordedAt: number;
    /** Last deletion failure, retained so the next pass retries instead of forgetting. */
    lastError?: string;
}
/** Construction seams; the defaults are the production ones. */
export interface SpillLedgerOptions {
    /** Entry cap; tests use a small one instead of writing 4096 lines. */
    maxEntries?: number;
    /** Clock seam. */
    now?: () => number;
    /** Called at most once when the ledger can no longer write to disk. */
    report?: (message: string) => void;
}
/** What {@link SpillLedger.record} accepts from a settlement. */
export interface SpillLedgerRecord {
    path: string;
    bytes: number;
    pid?: number;
    sessionId?: string;
}
/**
 * The ledger path for one environment.
 * @param env - the environment to resolve `DSH_HOME` from.
 * @returns the absolute ledger file path.
 */
export declare function spillLedgerFile(env?: NodeJS.ProcessEnv): string;
/**
 * Describe a filesystem error without leaking a stack into a report.
 * @param error - the thrown value.
 * @returns a compact code-and-message description.
 */
export declare function describeSpillError(error: unknown): string;
/**
 * The settled-spill ledger.
 *
 * Construction is side-effect free; the file is read on first use and written
 * with an append plus an atomic rewrite when the entry cap or a state change
 * requires compaction.
 */
export declare class SpillLedger {
    /** Absolute path of the JSONL file. */
    readonly file: string;
    private readonly maxEntries;
    private readonly now;
    private readonly report;
    private readonly entriesByPath;
    /** Entries whose write failed and must survive the next reload. */
    private readonly pendingWrites;
    /** Paths deleted in memory whose rewrite has not landed yet. */
    private readonly pendingForgets;
    private loaded;
    private degradedReason;
    private reported;
    private directoryReady;
    private modeChecked;
    constructor(file: string, options?: SpillLedgerOptions);
    /**
     * Acquire the ledger's cross-process sidecar and run one synchronous section.
     * @param run - the section to run while the lock is held.
     * @returns the section's result.
     */
    private withLock;
    /** Keep only the newest maxEntries entries, in memory. */
    private trimLocked;
    /**
     * Reload the on-disk ledger under the lock, merge it by path with pending
     * entries, apply pending deletions, and report whether compaction is needed.
     */
    private reloadLocked;
    /**
     * Load and normalise the file under the cross-process lock: malformed lines
     * are dropped, the last record for one path wins and only the newest entries
     * survive the cap.
     * @returns nothing; entries are available through {@link entries}.
     */
    load(): void;
    /**
     * Every retained entry, oldest first. Reloads and merges the on-disk file
     * under the cross-process lock before taking the snapshot.
     * @returns a fresh snapshot; mutating it does not change the ledger.
     */
    entries(): SpillLedgerEntry[];
    /** The one degradation reason, or null while the ledger can still write. */
    degraded(): string | null;
    /**
     * Record one settled spill. Duplicate paths replace the previous entry.
     * The disk is reloaded and merged under the cross-process lock first; a write
     * failure degrades to memory without throwing.
     * @param input - the settled path and its facts.
     * @returns nothing.
     */
    record(input: SpillLedgerRecord): void;
    /**
     * Drop entries whose files are gone or were just deleted.
     * @param paths - the paths to forget.
     * @returns nothing.
     */
    forget(paths: readonly string[]): void;
    /**
     * Keep entries whose deletion failed, with the failure attached.
     * @param failures - the paths and their errors.
     * @returns nothing.
     */
    noteFailures(failures: readonly {
        path: string;
        error: string;
    }[]): void;
    /** Force the in-memory state to disk (used after a pass changed entries). */
    flush(): void;
    /** Append one record while the caller holds the cross-process lock. */
    private appendLineLocked;
    /** Write the whole in-memory state to a unique temporary and replace atomically. */
    private rewriteLocked;
    /** Create `$DSH_HOME` when the first write happens before the host did. */
    private ensureDirectory;
    /** Keep the file at 0600 even when it predates this code path. */
    private ensureMode;
    /** Record once, and never throw out of a command's settlement path. */
    private degrade;
    /** Count non-empty lines to detect a file that needs compaction. */
    private rawEntryCount;
}
/**
 * A code comparison for a thrown filesystem error.
 * @param error - the thrown value.
 * @param code - the code to test.
 * @returns whether the error carries that code.
 */
export declare function isCode(error: unknown, code: string): boolean;
/**
 * The process-wide ledger for the current `DSH_HOME`.
 * @param env - the environment to resolve the file from.
 * @returns the shared ledger instance.
 */
export declare function getSpillLedger(env?: NodeJS.ProcessEnv): SpillLedger;
/**
 * Record one settled stream when the host actually produced a spill file.
 * Never throws: settlement belongs to the command, not to retention.
 * @param input - the settled path and its facts.
 * @returns whether the entry reached the in-memory ledger.
 */
export declare function recordSettledSpill(input: SpillLedgerRecord): boolean;
