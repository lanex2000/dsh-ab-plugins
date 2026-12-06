import { toOutcome } from './ptc/outcome.js';
import { outcomeSchema } from './ptc/schema.js';
/** No raw receipt exists for data-less failures; replay the serializable error facts instead. */
function nativeValue(value) {
    const outcome = value;
    return outcome.data ?? outcome;
}
/** Host failures without a value have no Native receipt to replay. */
function nativeResult(result) {
    if (result.isError)
        return result;
    return { ...result, value: nativeValue(result.value) };
}
/** Adapt a raw kernel definition without registering it or retaining per-call state. */
export function canonicalOutput(tool, definition) {
    const { output } = definition;
    return {
        ...definition,
        execute: async (args, exec) => toOutcome(tool, args, await definition.execute(args, exec)),
        // Hooks belong to the raw Native projection; preserve execution identity and
        // content while leaving the host's final canonical value untouched.
        ...(definition.projectContent ? {
            projectContent: (exec, result) => definition.projectContent(exec, nativeResult(result)),
        } : {}),
        ...(definition.finalizeContent ? {
            finalizeContent: (exec, result) => definition.finalizeContent(exec, nativeResult(result)),
        } : {}),
        output: {
            ...output,
            schema: outcomeSchema(output.schema),
            render: (args, value) => output.render(args, nativeValue(value)),
            ...(output.presentationMeta ? {
                presentationMeta: (args, value) => output.presentationMeta(args, nativeValue(value)),
            } : {}),
        },
    };
}
