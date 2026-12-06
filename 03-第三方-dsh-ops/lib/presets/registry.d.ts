/** Built-in consumer state; Compatibility is retired by the single-row model. */
import type { Context } from '../adapter/dsh/types.js';
import type { ModeConfig } from './config.js';
import type { ModeId } from './types.js';
declare module '@deepseek-ai/cordis' {
    interface Events {
        /** A built-in consumer changed its enabled state or configuration. */
        'dsh-ops/modes'(): void;
    }
}
/**
 * Register one enabled mode row.
 * @param ctx - the row's context.
 * @param id - the mode the row enables.
 * @param config - the row's resolved configuration.
 * @returns the disposer that unregisters the mode.
 */
export declare function joinMode(ctx: Context, id: ModeId, config: ModeConfig): () => void;
/**
 * The enabled modes and their configuration.
 * @param ctx - any context on the root.
 * @returns a snapshot keyed by mode id.
 */
export declare function enabledModes(ctx: Context): ReadonlyMap<ModeId, ModeConfig>;
/**
 * Observe built-in consumer changes.
 * @param ctx - the row's context; the listener is disposed with it.
 * @param listener - the callback to run after a change.
 * @returns the unsubscribe function.
 */
export declare function onModesChange(ctx: Context, listener: () => void): () => void;
