/**
 * Bounded retention for the host's complete-output spill files.
 *
 * The host `subprocess-local` provider writes each complete stream that
 * overflows the in-memory tail to a 0600 `.log` file inside a private
 * `<tmpdir>/dsh-subprocess-<6 random characters>/` directory, keeps it "until
 * external cleanup" and never unlinks it. That cleanup does not exist in DSH
 * 0.2.2-rc.1, so without this module every successful, failed, cancelled or
 * timed-out long command leaks its full output until the OS temp cleaner
 * intervenes.
 *
 * This module performs the missing cleanup with an ownership rule that errs on
 * the side of leaving files alone:
 *
 * - only a path recorded in `spill-ledger.ts` at a settlement is a candidate;
 * - the path must resolve to `<realpath(tmpdir)>/dsh-subprocess-<6>/` with the
 *   provider's exact file-name shape and the recording pid;
 * - the file must be a regular file (no symlink), and on POSIX its directory
 *   must be owned by this user with mode 0700;
 * - the file's mtime must be older than the retention window, or the total
 *   retained bytes must exceed the budget (oldest files first);
 * - only individual files are unlinked. The provider creates its directory
 *   once per process and never recreates it, and its random suffix does not
 *   name a pid, so deleting a directory could permanently disable spilling for
 *   a live host. This module never removes a directory.
 *
 * A failed unlink (EPERM/EACCES/E BUSY) keeps the ledger entry with
 * `lastError` so the next pass retries it; it is never forgotten.
 *
 * @module dsh-ops/shells/spill-retention
 */
import { type SpillLedger } from './spill-ledger.js';
/** Default retention window; aligned with the upstream spill-local `cleanupPeriodDays`. */
export declare const DEFAULT_SPILL_RETENTION_DAYS = 30;
/** Default total byte budget for retained spill files, in MiB. */
export declare const DEFAULT_SPILL_TOTAL_BUDGET_MIB = 256;
/** Automatic bounded passes are on by default. */
export declare const DEFAULT_SPILL_SWEEP_ENABLED = true;
/** How often an active component runs one bounded pass. */
export declare const SPILL_SWEEP_INTERVAL_MS: number;
/** Settlements between two bounded passes; each pass is capped independently. */
export declare const SPILL_SETTLEMENTS_PER_SWEEP = 256;
/** Hard cap on files one pass may unlink, so activation never stalls on I/O. */
export declare const MAX_SPILL_FILES_PER_PASS = 64;
/** The host's private spill directory name: prefix plus `mkdtemp`'s six characters. */
export declare const SPILL_DIRECTORY_PATTERN: RegExp;
/** The host's exact per-stream file name. */
export declare const SPILL_FILE_PATTERN: RegExp;
/** The three operator-facing retention keys, resolved. */
export interface SpillRetentionConfig {
    /** Files whose mtime is older than this many days are evicted; 0 reports only. */
    retentionDays: number;
    /** Retained spill bytes allowed; 0 means no budget. */
    totalBudgetMiB: number;
    /** Whether an active component runs automatic passes. */
    sweepEnabled: boolean;
}
/** Defaults applied when a caller has no resolved configuration. */
export declare const DEFAULT_SPILL_RETENTION: SpillRetentionConfig;
/** One eligible file observed at a pass. */
export interface SpillObservation {
    path: string;
    size: number;
    mtimeMs: number;
}
/** One ledger entry this pass declined to touch, with the reason a report can show. */
export interface SpillSkip {
    path: string;
    reason: string;
}
/** Inputs of the pure eviction plan. */
export interface SpillEvictionOptions {
    now: number;
    /** Retention window in milliseconds; null means report-only (never evict). */
    retentionMs: number | null;
    /** Total byte budget; Infinity disables the budget. */
    maxTotalBytes: number;
    /** Cap on evictions this pass. */
    maxFilesPerPass: number;
}
/** The pure eviction decision, before any filesystem mutation. */
export interface SpillEvictionPlan {
    /** Every file older than the window, oldest first (may exceed the pass cap). */
    expired: SpillObservation[];
    /** The files this pass should unlink, oldest first, at most `maxFilesPerPass`. */
    evict: SpillObservation[];
    /** The files a pass leaves alone. */
    kept: SpillObservation[];
    /** Total bytes of every observation, before eviction. */
    totalBytes: number;
    /** Total bytes of {@link expired}. */
    expiredBytes: number;
}
/** The structural subset of `fs.Stats` a pass reads. */
export interface SpillStats {
    isFile(): boolean;
    isDirectory(): boolean;
    isSymbolicLink(): boolean;
    size: number;
    mtimeMs: number;
    mode: number;
    uid: number;
}
/** Filesystem seam; tests inject failures and fake entries through it. */
export interface SpillFilesystem {
    realpath(file: string): string;
    lstat(file: string): SpillStats;
    stat(file: string): SpillStats;
    unlink(file: string): void;
}
/** The production seam. */
export declare const NODE_SPILL_FILESYSTEM: SpillFilesystem;
/** One read-only or mutating pass. */
export interface SpillPassOptions {
    config?: SpillRetentionConfig;
    ledger?: SpillLedger;
    now?: number;
    tmpdir?: string;
    fs?: SpillFilesystem;
    platform?: NodeJS.Platform;
    uid?: number;
    maxFilesPerPass?: number;
}
/** What one pass observed and did. */
export interface SpillReport {
    checkedAt: number;
    ledger: {
        file: string;
        entries: number;
        degraded: string | null;
    };
    retention: SpillRetentionConfig;
    /** Ledger files that exist and pass every shape check. */
    existingFiles: number;
    existingBytes: number;
    /** How many of those are already older than the window. */
    expiredFiles: number;
    expiredBytes: number;
    /** Ledger entries left alone, with the reason (other providers, foreign files). */
    unknown: SpillSkip[];
    /** Entries a previous or this pass could not delete; retained for a retry. */
    failures: {
        path: string;
        error: string;
    }[];
    /** Entries whose file is already gone. */
    missing: number;
    /** Files this pass chose to delete (0 in a report-only pass). */
    planned: number;
    plannedBytes: number;
    /** Files actually unlinked by this pass. */
    deleted: string[];
    deletedBytes: number;
    remainingFiles: number;
    remainingBytes: number;
    /** Set when the pass could not even resolve the temporary directory. */
    fatal?: string;
}
/**
 * The pure eviction decision.
 *
 * Expired files go first, then the oldest remaining files until the byte
 * budget is met; both are capped by `maxFilesPerPass`. A file whose mtime is
 * exactly `now - retentionMs` is kept: the window is strictly older-than.
 * @param observed - every eligible file the pass could see.
 * @param options - clock, window, budget and cap.
 * @returns the plan; it never mutates the input.
 */
export declare function planSpillEviction(observed: readonly SpillObservation[], options: SpillEvictionOptions): SpillEvictionPlan;
/**
 * Observe the ledger and its files without changing anything.
 * @param options - configuration and seams.
 * @returns the report.
 */
export declare function inspectSpills(options?: SpillPassOptions): SpillReport;
/**
 * Run one bounded pass that may unlink eligible files.
 * The caller decides whether the automatic trigger is enabled; an explicit
 * sweep still obeys `retentionDays: 0` (report only).
 * @param options - configuration and seams.
 * @returns the report, including what was deleted this pass.
 */
export declare function sweepSpills(options?: SpillPassOptions): SpillReport;
/**
 * Project the resolved plugin config onto the retention keys.
 * @param config - the resolved row configuration.
 * @returns the retention configuration.
 */
export declare function spillRetentionConfig(config: Pick<{
    spillRetentionDays: number;
    spillTotalBudgetMiB: number;
    spillSweepEnabled: boolean;
}, 'spillRetentionDays' | 'spillTotalBudgetMiB' | 'spillSweepEnabled'>): SpillRetentionConfig;
