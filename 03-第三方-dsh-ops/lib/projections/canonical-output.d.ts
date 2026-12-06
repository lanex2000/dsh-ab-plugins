/** One execution contract with independent Native text and typed program output. */
import type { ToolDefinition } from '../adapter/dsh/types.js';
/** Adapt a raw kernel definition without registering it or retaining per-call state. */
export declare function canonicalOutput(tool: string, definition: ToolDefinition): ToolDefinition;
