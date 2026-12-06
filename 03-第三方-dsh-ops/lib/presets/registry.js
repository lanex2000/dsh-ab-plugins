const states = new WeakMap();
/** The shared state of one Cordis root. */
function stateOf(ctx) {
    const key = ctx.root ?? ctx;
    let state = states.get(key);
    if (state === undefined) {
        state = { modes: new Map() };
        states.set(key, state);
    }
    return state;
}
/** Emit a built-in consumer change. */
function notify(ctx) {
    try {
        ctx.emit('dsh-ops/modes');
    }
    catch { /* an observer's failure is reported by that observer */ }
}
/**
 * Register one enabled mode row.
 * @param ctx - the row's context.
 * @param id - the mode the row enables.
 * @param config - the row's resolved configuration.
 * @returns the disposer that unregisters the mode.
 */
export function joinMode(ctx, id, config) {
    const state = stateOf(ctx);
    state.modes.set(id, config);
    notify(ctx);
    return () => {
        if (state.modes.get(id) !== config)
            return;
        state.modes.delete(id);
        notify(ctx);
    };
}
/**
 * The enabled modes and their configuration.
 * @param ctx - any context on the root.
 * @returns a snapshot keyed by mode id.
 */
export function enabledModes(ctx) {
    return new Map(stateOf(ctx).modes);
}
/**
 * Observe built-in consumer changes.
 * @param ctx - the row's context; the listener is disposed with it.
 * @param listener - the callback to run after a change.
 * @returns the unsubscribe function.
 */
export function onModesChange(ctx, listener) {
    return ctx.on('dsh-ops/modes', listener);
}
