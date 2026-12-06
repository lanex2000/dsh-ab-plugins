import type { Row, CoreBucket, ArchiveMember, FoldedEvents, FoldContext } from './types.js';
/**
 * Read one NDJSON append log, counting lines that are not objects instead of
 * failing the whole fold on one bad byte sequence.
 * @param {string} text - the file contents.
 * @returns {{records: object[], malformed: number}} the parsed records.
 */
export declare function parseAppendLog(text: string): {
    records: Row[];
    malformed: number;
};
/**
 * Fold one session's records into the document `panel.html` reads.
 * @param {object[]} records - parsed append-log records, in order.
 * @param {{config?: object, meta?: object, droppedEvents?: number, malformed?: number}} [context] - fold inputs.
 * @returns {object} the panel document.
 */
export declare function foldRecords(records: readonly unknown[], context?: FoldContext): {
    schemaVersion: number;
    format: string;
    meta: {
        pluginVersion: string | undefined;
        platform: string;
        node: string;
        argv: string[];
        sessionId: string | undefined;
        cwd: string | undefined;
        startedAt: string | undefined;
        endedAt: string | undefined;
    };
    metrics: {
        toolCallsByName: Record<string, number>;
        usage: Record<CoreBucket, number> & {
            grandTotal: number;
            reasoningTokens?: number;
        };
        usageBucketsSeen: string[];
        turnEndReason: string | undefined;
        malformed: number;
        turns: number;
        steps: number;
        stepsWithUsage: number;
        toolCalls: number;
        toolErrors: number;
        textChars: number;
        thinkingChars: number;
        eventCount: number;
        usageReported: boolean;
        format: string;
        sessionId: string | undefined;
        startedAt: string | undefined;
        endedAt: string | undefined;
        durationMs: number;
    };
    conversation: Row[];
    trace: Row[];
    verify: {
        checks: number;
        passed: number;
        failed: number;
        degraded: boolean;
        notes: string[];
    };
    events: FoldedEvents;
    archive: ArchiveMember[];
    limits: {
        textLimit: number;
        maxSessionBytes: number;
        truncated: boolean;
        droppedEvents: number;
        droppedChars: number;
        traceTruncated: boolean;
        conversationTruncated: boolean;
        trimmed: boolean;
        trimmedRows: number;
    };
};
/**
 * Shrink a document until it fits `cap`, dropping the oldest view rows first.
 * Metrics and usage totals are never dropped: they stay the complete accounting.
 * @returns {{text: string, bytes: number, trimmedRows: number}} the fitted text.
 */
export declare function fitDocument(document: ReturnType<typeof foldRecords>, cap: number): {
    text: string;
    bytes: number;
    trimmedRows: number;
};
