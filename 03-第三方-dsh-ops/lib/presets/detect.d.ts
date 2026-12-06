/** Built-in preset identities are product defaults, never consumer-registry policy. */
import type { Context, Agent } from '../adapter/dsh/types.js';
import { type ModeId } from './types.js';
export declare function modeOf(ctx: Context, agent: Agent): ModeId | undefined;
