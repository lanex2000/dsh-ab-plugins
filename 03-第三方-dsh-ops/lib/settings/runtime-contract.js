export const RUNTIME_ACTIONS = ['install-bash', 'remove-bash', 'upgrade-pwsh'];
/** The executors an operator may choose: the packaged Niubash rung, or a Git Bash/MSYS executable. */
export const BASH_SOURCES = ['niubash', 'git'];
const codec = (name, parse) => ({
    mode: 'strict', typeSymbol: `dsh-ops#${name}`, create: () => ({ parse }),
});
function enumValue(value, choices) {
    if (typeof value !== 'string' || !choices.includes(value))
        throw new Error(`Expected one of: ${choices.join(', ')}`);
    return value;
}
export const parseAction = (value) => enumValue(value, RUNTIME_ACTIONS);
export const parseSource = (value) => enumValue(value, BASH_SOURCES);
/**
 * Validate one selection request. `path` is only meaningful for `git`, so a
 * request that carries it beside `niubash` is refused instead of ignored.
 * @param value - the wire value.
 * @returns the parsed request.
 */
export function parseSelection(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('Expected a selection object');
    const record = value;
    for (const key of Object.keys(record)) {
        if (key !== 'source' && key !== 'path')
            throw new Error(`unexpected selection key ${JSON.stringify(key)}`);
    }
    const source = parseSource(record.source);
    if (record.path === undefined)
        return { source };
    if (typeof record.path !== 'string')
        throw new Error('path must be a string');
    if (source !== 'git')
        throw new Error('path applies only to the git source');
    return { source, path: record.path };
}
function planId(value) {
    if (typeof value !== 'string' || !/^[a-f0-9-]{36}$/.test(value))
        throw new Error('Expected a current runtime plan identifier');
    return value;
}
const jsonResult = codec('RuntimeResult', value => value);
function method(name, parameter, cancellable = false) {
    return { id: `dsh-ops#opsSettings/${name}`, service: 'opsSettings', namespace: 'opsSettings', method: name,
        invocation: { kind: 'direct' }, result: jsonResult,
        parameters: parameter ? [{ name: parameter.wire, wire: parameter.wire, source: 'json', codec: parameter.codec }] : [],
        ...(cancellable ? { cancellation: { parameter: 'signal' } } : {}),
    };
}
export const RUNTIME_DESCRIPTORS = Object.freeze([
    method('snapshot'), method('plan', { wire: 'action', codec: codec('RuntimeAction', parseAction) }),
    method('select', { wire: 'selection', codec: codec('BashSelection', parseSelection) }),
    method('execute', { wire: 'id', codec: codec('RuntimePlanId', planId) }, true),
    method('applyDefaultPreset'),
]);
export const RUNTIME_REMOTE = Object.freeze({ package: 'dsh-ops', descriptors: RUNTIME_DESCRIPTORS });
