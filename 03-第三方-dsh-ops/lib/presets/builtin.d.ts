/** Built-in defaults are plans for the same assembler used by external presets. */
import type { Context } from '../adapter/dsh/types.js';
import type { ConsumerGate } from '../consumer/types.js';
import { type DiscoveryConfig } from '../discovery/config.js';
import { type ModeConfig } from './config.js';
import type { ModeId } from './types.js';
export declare function replacementTargets(mode: ModeId, platform?: string, hidePwsh?: boolean): ReadonlyMap<string, string>;
export declare function applyMode(root: Context, rawConfig: unknown, mode: ModeId): void;
/**
 * The gate one built-in mode hands its consumer.
 *
 * The consumer forwards its gate keys to the PTC publication, so the batching
 * switch rides here instead of changing the PTC configuration contract.
 * @param root - the row context the gate observes mode changes on.
 * @param mode - the mode the gate admits.
 * @param batching - whether the PTC publication delivers batching guidance.
 * @returns a consumer gate that also carries the batching switch.
 */
export declare function modeGate(root: Context, mode: ModeId, batching: boolean, telemetry?: boolean): ConsumerGate & {
    batching: boolean;
    telemetry: boolean;
};
export interface BuiltinConsumerOptions {
    discovery?: DiscoveryConfig;
    enabled?: boolean;
    dynamic?: boolean;
}
export declare function applyResolvedMode(root: Context, config: ModeConfig, mode: ModeId, options?: BuiltinConsumerOptions): void;
