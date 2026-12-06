/**
 * What each mode contributes to a session of its preset.
 *
 * This table is the product contract between the five mode rows and the shared
 * publication controllers: resident OPS tools, official tools replaced once
 * their OPS counterpart is visible, and whether the mode consumes the advanced
 * file tools through the discovery entry.
 */
import type { OfficialReplacement } from '../capabilities/replacements.js';
import type { ModeId } from './types.js';
export { NATIVE_RESIDENT_RAW, SHELL_OFFICIAL_NAMES } from '../capabilities/profiles.js';
/** One mode's publication and replacement policy. */
export interface ModePlan {
    /** Publish the resident native file tools for matching Agents. */
    nativeFiles: boolean;
    /** Official file tools replaced once their OPS counterpart is visible in the same scope. */
    replacements: readonly OfficialReplacement[];
    /** Publish the independent OPS Bash tool when the row is on. */
    shell: boolean;
    /** Publish the PTC SDK APIs for matching Agents. */
    ptc: boolean;
    /** Progressive discovery population for matching Agents. */
    discovery: 'none' | 'advanced' | 'all';
    /** The mode's routing section suffix; null publishes no routing text. */
    section: string | null;
}
/** Everything one mode publishes; consumers read this instead of branching on ids. */
export declare const MODE_PLANS: Readonly<Record<ModeId, ModePlan>>;
/**
 * The resident native capability names of one mode.
 * @param mode - the mode to read.
 * @returns public OPS names, or an empty list when the mode publishes no native file tools.
 */
export declare function residentTools(mode: ModeId): readonly string[];
