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
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { dshHome } from '../paths.js';
/** File name of the ledger inside `DSH_HOME`. */
export const SPILL_LEDGER_FILE = 'ops-spill-ledger.jsonl';
/** Maximum entries kept after load and after every append. */
export const MAX_SPILL_LEDGER_ENTRIES = 4096;
/** POSIX mode of the ledger file: it only ever names paths, but stays private. */
const LEDGER_MODE = 0o600;
/** A separate sidecar serialises ledger writers across processes. */
const LEDGER_LOCK_SUFFIX = '.lock';
const LOCK_WAIT_MS = 5_000;
const LOCK_RETRY_MS = 25;
/** A holder only writes a few kilobytes, so a sidecar older than this is a stale candidate. */
const LOCK_STALE_MS = 60_000;
/** Blocking sleep for the bounded synchronous lock wait. */
const sleepSync = (ms) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); };
/**
 * Whether an old sidecar still names a live process. Unreadable/non-token content
 * is treated as live; only an empty or provably dead holder is reclaimable.
 */
function lockHolderAlive(lock) {
    let text;
    try {
        text = fs.readFileSync(lock, 'utf8').trim();
    }
    catch {
        return true;
    }
    if (text === '')
        return false;
    const pid = Number.parseInt(text.split('-', 1)[0], 10);
    if (!Number.isSafeInteger(pid) || pid <= 0)
        return false;
    if (pid === process.pid)
        return true;
    try {
        process.kill(pid, 0);
        return true;
    }
    catch (error) {
        return !isCode(error, 'ESRCH');
    }
}
/**
 * The ledger path for one environment.
 * @param env - the environment to resolve `DSH_HOME` from.
 * @returns the absolute ledger file path.
 */
export function spillLedgerFile(env = process.env) {
    return path.join(dshHome(env), SPILL_LEDGER_FILE);
}
/**
 * Read one ledger line, rejecting anything a compromised or truncated file
 * could put there. A malformed line is skipped, never trusted.
 * @param line - one JSONL line.
 * @returns the validated entry, or undefined.
 */
function parseLedgerLine(line) {
    let value;
    try {
        value = JSON.parse(line);
    }
    catch {
        return undefined;
    }
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        return undefined;
    const raw = value;
    if (typeof raw.path !== 'string' || raw.path === '' || !path.isAbsolute(raw.path))
        return undefined;
    if (typeof raw.bytes !== 'number' || !Number.isFinite(raw.bytes) || raw.bytes < 0)
        return undefined;
    if (typeof raw.pid !== 'number' || !Number.isSafeInteger(raw.pid) || raw.pid <= 0)
        return undefined;
    if (typeof raw.recordedAt !== 'number' || !Number.isFinite(raw.recordedAt))
        return undefined;
    if (raw.sessionId !== undefined && typeof raw.sessionId !== 'string')
        return undefined;
    if (raw.lastError !== undefined && typeof raw.lastError !== 'string')
        return undefined;
    return {
        path: raw.path,
        bytes: raw.bytes,
        pid: raw.pid,
        recordedAt: raw.recordedAt,
        ...(raw.sessionId === undefined ? {} : { sessionId: raw.sessionId }),
        ...(raw.lastError === undefined ? {} : { lastError: raw.lastError }),
    };
}
/**
 * Describe a filesystem error without leaking a stack into a report.
 * @param error - the thrown value.
 * @returns a compact code-and-message description.
 */
export function describeSpillError(error) {
    if (error === null || typeof error !== 'object')
        return String(error);
    const code = 'code' in error && typeof error.code === 'string' ? error.code + ': ' : '';
    const message = 'message' in error ? String(error.message ?? '') : String(error);
    return code + message;
}
/** Order entries oldest first; ties keep path order so a pass is deterministic. */
function oldestFirst(a, b) {
    return a.recordedAt - b.recordedAt || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
}
/**
 * The settled-spill ledger.
 *
 * Construction is side-effect free; the file is read on first use and written
 * with an append plus an atomic rewrite when the entry cap or a state change
 * requires compaction.
 */
export class SpillLedger {
    /** Absolute path of the JSONL file. */
    file;
    maxEntries;
    now;
    report;
    entriesByPath = new Map();
    /** Entries whose write failed and must survive the next reload. */
    pendingWrites = new Set();
    /** Paths deleted in memory whose rewrite has not landed yet. */
    pendingForgets = new Set();
    loaded = false;
    degradedReason = null;
    reported = false;
    directoryReady = false;
    modeChecked = false;
    constructor(file, options = {}) {
        this.file = file;
        this.maxEntries = Math.max(1, options.maxEntries ?? MAX_SPILL_LEDGER_ENTRIES);
        this.now = options.now ?? (() => Date.now());
        this.report = options.report;
    }
    /**
     * Acquire the ledger's cross-process sidecar and run one synchronous section.
     * The sidecar is created exclusively and carries this process's token; release
     * removes it only when that exact token is still there. An old sidecar whose
     * recorded holder is provably gone is reclaimed after {@link LOCK_STALE_MS}.
     * @param run - the section to run while the lock is held.
     * @returns the section's result.
     */
    withLock(run) {
        this.ensureDirectory();
        const lock = `${this.file}${LEDGER_LOCK_SUFFIX}`;
        const token = `${process.pid}-${randomUUID()}`;
        const started = Date.now();
        let handle;
        for (;;) {
            try {
                handle = fs.openSync(lock, 'wx', LEDGER_MODE);
                break;
            }
            catch (error) {
                if (!isCode(error, 'EEXIST'))
                    throw error;
                try {
                    const info = fs.statSync(lock);
                    if (info.mtimeMs > 0 && Date.now() - info.mtimeMs > LOCK_STALE_MS && !lockHolderAlive(lock)) {
                        fs.rmSync(lock, { force: true });
                        continue;
                    }
                }
                catch (statError) {
                    if (isCode(statError, 'ENOENT'))
                        continue;
                    // An unreadable sidecar is not proof the holder is gone.
                }
                if (Date.now() - started >= LOCK_WAIT_MS)
                    throw new Error(`spill ledger lock is busy: ${lock}`);
                sleepSync(LOCK_RETRY_MS);
            }
        }
        let owned = false;
        try {
            fs.writeFileSync(handle, token, { encoding: 'utf8' });
            owned = true;
            fs.closeSync(handle);
            handle = undefined;
            return run();
        }
        finally {
            if (handle !== undefined) {
                try {
                    fs.closeSync(handle);
                }
                catch { /* the lock is released by removing the name below */ }
            }
            try {
                if (!owned || fs.readFileSync(lock, 'utf8') === token)
                    fs.rmSync(lock, { force: true });
            }
            catch { /* a lost sidecar is not a ledger failure */ }
        }
    }
    /** Keep only the newest {@link maxEntries} entries, in memory. */
    trimLocked() {
        if (this.entriesByPath.size <= this.maxEntries)
            return;
        const all = [...this.entriesByPath.values()].sort(oldestFirst);
        const keep = new Set(all.slice(all.length - this.maxEntries).map(entry => entry.path));
        for (const file of [...this.entriesByPath.keys()])
            if (!keep.has(file))
                this.entriesByPath.delete(file);
    }
    /**
     * Reload the on-disk ledger while the lock is held, merge it by path with any
     * entries this process could not previously persist, apply pending deletions,
     * and report whether the file needs compaction.
     * @returns the disk map and whether a rewrite is required.
     */
    reloadLocked() {
        this.loaded = true;
        let text;
        try {
            text = fs.readFileSync(this.file, 'utf8');
        }
        catch (error) {
            if (!isCode(error, 'ENOENT'))
                this.degrade(`read failed: ${describeSpillError(error)}`);
            const merged = new Map();
            for (const file of this.pendingWrites) {
                const pending = this.entriesByPath.get(file);
                if (pending !== undefined)
                    merged.set(file, pending);
            }
            for (const file of this.pendingForgets)
                merged.delete(file);
            this.entriesByPath.clear();
            for (const [file, entry] of merged)
                this.entriesByPath.set(file, entry);
            this.trimLocked();
            return { onDisk: new Map(), compacted: false };
        }
        const onDisk = new Map();
        let malformed = 0;
        let duplicates = 0;
        for (const line of text.split('\n')) {
            if (line.trim() === '')
                continue;
            const entry = parseLedgerLine(line);
            if (entry === undefined) {
                malformed++;
                continue;
            }
            if (onDisk.has(entry.path))
                duplicates++;
            // Re-insert so the most recent occurrence keeps the newest position.
            onDisk.delete(entry.path);
            onDisk.set(entry.path, entry);
        }
        const merged = new Map(onDisk);
        // Unsaved entries win only when they are not older than what another
        // process has already persisted for the same path.
        for (const file of this.pendingWrites) {
            const pending = this.entriesByPath.get(file);
            if (pending === undefined)
                continue;
            const current = merged.get(file);
            if (current === undefined || pending.recordedAt >= current.recordedAt)
                merged.set(file, pending);
        }
        for (const file of this.pendingForgets)
            merged.delete(file);
        this.entriesByPath.clear();
        for (const [file, entry] of merged)
            this.entriesByPath.set(file, entry);
        this.trimLocked();
        // A pending write whose facts are now on disk no longer needs protection.
        for (const file of [...this.pendingWrites]) {
            const disk = onDisk.get(file);
            const memory = this.entriesByPath.get(file);
            if (disk !== undefined && memory !== undefined && disk.recordedAt >= memory.recordedAt)
                this.pendingWrites.delete(file);
        }
        return {
            onDisk,
            compacted: malformed > 0 || duplicates > 0 || this.rawEntryCount(text) !== this.entriesByPath.size,
        };
    }
    /**
     * Load and normalise the file under the cross-process lock: malformed lines
     * are dropped, the last record for one path wins and only the newest entries
     * survive the cap.
     * @returns nothing; entries are available through {@link entries}.
     */
    load() {
        try {
            this.withLock(() => {
                const state = this.reloadLocked();
                if (state.compacted)
                    this.rewriteLocked();
            });
        }
        catch (error) {
            this.degrade(`read failed: ${describeSpillError(error)}`);
        }
    }
    /**
     * Every retained entry, oldest first. The on-disk file is reloaded and merged
     * under the cross-process lock before the snapshot is taken, so a sweep sees
     * entries another process settled after this one loaded.
     * @returns a fresh snapshot; mutating it does not change the ledger.
     */
    entries() {
        try {
            this.withLock(() => this.reloadLocked());
        }
        catch (error) {
            this.degrade(`read failed: ${describeSpillError(error)}`);
        }
        return [...this.entriesByPath.values()].sort(oldestFirst);
    }
    /** The one degradation reason, or null while the ledger can still write. */
    degraded() {
        return this.degradedReason;
    }
    /**
     * Record one settled spill. Duplicate paths replace the previous entry.
     * The disk is reloaded and merged under the cross-process lock first; a write
     * failure degrades to memory without throwing.
     * @param input - the settled path and its facts.
     * @returns nothing.
     */
    record(input) {
        if (input === null || typeof input !== 'object')
            return;
        if (typeof input.path !== 'string' || input.path === '' || !path.isAbsolute(input.path))
            return;
        const bytes = typeof input.bytes === 'number' && Number.isFinite(input.bytes) && input.bytes >= 0 ? input.bytes : 0;
        const pid = typeof input.pid === 'number' && Number.isSafeInteger(input.pid) && input.pid > 0 ? input.pid : process.pid;
        const entry = {
            path: input.path,
            bytes,
            pid,
            recordedAt: Math.round(this.now()),
            ...(typeof input.sessionId === 'string' && input.sessionId !== '' ? { sessionId: input.sessionId } : {}),
        };
        this.entriesByPath.set(entry.path, entry);
        this.pendingWrites.add(entry.path);
        try {
            this.withLock(() => {
                const state = this.reloadLocked();
                const disk = state.onDisk.get(entry.path);
                if (disk !== undefined && disk.recordedAt > entry.recordedAt) {
                    // Another process settled this path later; its facts win.
                    this.pendingWrites.delete(entry.path);
                    return;
                }
                this.entriesByPath.set(entry.path, entry);
                this.trimLocked();
                if (this.entriesByPath.get(entry.path) !== entry)
                    this.rewriteLocked();
                else if (state.compacted || state.onDisk.size >= this.maxEntries)
                    this.rewriteLocked();
                else if (disk === undefined || disk.recordedAt !== entry.recordedAt || disk.bytes !== entry.bytes)
                    this.appendLineLocked(entry);
                this.pendingWrites.delete(entry.path);
            });
        }
        catch (error) {
            this.degrade(`write failed: ${describeSpillError(error)}`);
        }
    }
    /**
     * Drop entries whose files are gone or were just deleted. Deletions are
     * reloaded under the lock and persisted by an atomic rewrite.
     * @param paths - the paths to forget.
     * @returns nothing.
     */
    forget(paths) {
        if (paths.length === 0)
            return;
        for (const file of paths)
            this.pendingForgets.add(file);
        try {
            this.withLock(() => {
                this.reloadLocked();
                for (const file of paths)
                    this.entriesByPath.delete(file);
                this.rewriteLocked();
                for (const file of paths)
                    this.pendingForgets.delete(file);
            });
        }
        catch (error) {
            this.degrade(`write failed: ${describeSpillError(error)}`);
        }
    }
    /**
     * Keep entries whose deletion failed, with the failure attached.
     * @param failures - the paths and their errors.
     * @returns nothing.
     */
    noteFailures(failures) {
        if (failures.length === 0)
            return;
        const changedPaths = [];
        try {
            this.withLock(() => {
                const state = this.reloadLocked();
                let changed = false;
                for (const failure of failures) {
                    const entry = this.entriesByPath.get(failure.path);
                    if (entry === undefined)
                        continue;
                    this.entriesByPath.set(failure.path, { ...entry, lastError: failure.error });
                    this.pendingWrites.add(failure.path);
                    changedPaths.push(failure.path);
                    changed = true;
                }
                if (changed || state.compacted)
                    this.rewriteLocked();
                for (const file of changedPaths)
                    this.pendingWrites.delete(file);
            });
        }
        catch (error) {
            this.degrade(`write failed: ${describeSpillError(error)}`);
        }
    }
    /** Force the in-memory state to disk (used after a pass changed entries). */
    flush() {
        try {
            this.withLock(() => {
                this.reloadLocked();
                this.rewriteLocked();
                this.pendingWrites.clear();
                this.pendingForgets.clear();
            });
        }
        catch (error) {
            this.degrade(`write failed: ${describeSpillError(error)}`);
        }
    }
    /** Append one record while the caller holds the cross-process lock. */
    appendLineLocked(entry) {
        this.ensureDirectory();
        fs.appendFileSync(this.file, JSON.stringify(entry) + '\n', { encoding: 'utf8', mode: LEDGER_MODE });
        this.ensureMode();
    }
    /** Write the whole in-memory state to a unique temporary and replace atomically. */
    rewriteLocked() {
        const lines = [...this.entriesByPath.values()].sort(oldestFirst).map(entry => JSON.stringify(entry));
        const body = lines.length === 0 ? '' : lines.join('\n') + '\n';
        const temporary = `${this.file}.${process.pid}.${randomUUID()}.tmp`;
        try {
            this.ensureDirectory();
            fs.writeFileSync(temporary, body, { encoding: 'utf8', mode: LEDGER_MODE });
            fs.renameSync(temporary, this.file);
            this.modeChecked = false;
            this.ensureMode();
        }
        catch (error) {
            try {
                fs.rmSync(temporary, { force: true });
            }
            catch { /* best effort */ }
            throw error;
        }
    }
    /** Create `$DSH_HOME` when the first write happens before the host did. */
    ensureDirectory() {
        if (this.directoryReady)
            return;
        fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
        this.directoryReady = true;
    }
    /** Keep the file at 0600 even when it predates this code path. */
    ensureMode() {
        if (this.modeChecked || process.platform === 'win32')
            return;
        try {
            fs.chmodSync(this.file, LEDGER_MODE);
        }
        catch { /* a filesystem without POSIX modes */ }
        this.modeChecked = true;
    }
    /** Record once, and never throw out of a command's settlement path. */
    degrade(reason) {
        if (this.degradedReason === null)
            this.degradedReason = reason;
        if (this.reported)
            return;
        this.reported = true;
        try {
            this.report?.(`dsh-ops: spill ledger cannot be written (${reason}); retaining entries in memory for this process only`);
        }
        catch { /* a hostile reporter must not fail the command */ }
    }
    /** Count non-empty lines to detect a file that needs compaction. */
    rawEntryCount(text) {
        let count = 0;
        for (const line of text.split('\n'))
            if (line.trim() !== '')
                count++;
        return count;
    }
}
/**
 * A code comparison for a thrown filesystem error.
 * @param error - the thrown value.
 * @param code - the code to test.
 * @returns whether the error carries that code.
 */
export function isCode(error, code) {
    return error !== null && typeof error === 'object' && 'code' in error && error.code === code;
}
const ledgers = new Map();
/**
 * The process-wide ledger for the current `DSH_HOME`.
 * @param env - the environment to resolve the file from.
 * @returns the shared ledger instance.
 */
export function getSpillLedger(env = process.env) {
    const file = spillLedgerFile(env);
    let ledger = ledgers.get(file);
    if (ledger === undefined) {
        ledger = new SpillLedger(file);
        ledgers.set(file, ledger);
    }
    return ledger;
}
/**
 * Record one settled stream when the host actually produced a spill file.
 * Never throws: settlement belongs to the command, not to retention.
 * @param input - the settled path and its facts.
 * @returns whether the entry reached the in-memory ledger.
 */
export function recordSettledSpill(input) {
    try {
        getSpillLedger().record(input);
        return true;
    }
    catch {
        return false;
    }
}
