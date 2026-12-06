/** Registry writes share one refusal window across all rows in a host root. */
import type { Context } from '../adapter/dsh/types.js';
export declare function publicationError(error: unknown): string;
export declare function appendReentry(error: unknown): boolean;
/**
 * Retain the exact scoped registry action and undo. Only a host append refusal
 * is deferred; ordinary errors remain synchronous for lifecycle rollback.
 * A queued registration is not visible/admitted until the host accepts it.
 * Cancel before disposing a row so pending work can never revive its context.
 */
export declare function publicationRegistration(ctx: Context, apply: () => (() => void)): () => void;
/** Immediate verification must wait for an owed registry write to settle. */
export declare function publicationPending(dispose: () => void): boolean;
export declare function publicationReady(dispose: () => void): Promise<void>;
