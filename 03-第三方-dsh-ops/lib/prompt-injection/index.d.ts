import type { Agent, Context } from '../adapter/dsh/types.js';
import type { PromptDisposer, StepTailProviderOptions, SystemSectionOptions } from './types.js';
export type { PromptContribution, PromptDisposer, StepTailContext, StepTailProviderOptions, SystemSectionOptions } from './types.js';
export { PromptProviderError } from './types.js';
/** Add an exact-agent literal section without shadowing another producer's section names. */
export declare function registerSystemSection(owner: Context, agent: Agent, options: SystemSectionOptions): PromptDisposer;
/**
 * Append plugin-attributed UserMessages to an accepted NONEMPTY user-message batch.
 * This is logged history, not an ephemeral request overlay or a per-LLM-call hook.
 * Disposal withdraws contributions only before this hook returns its batch to
 * the host pre-step. Afterwards the snapshot may be admitted even if disposed;
 * disposal does not revoke history. Replacements start on a subsequent nonempty batch.
 */
export declare function registerStepTailProvider(owner: Context, agent: Agent, options: StepTailProviderOptions): PromptDisposer;
