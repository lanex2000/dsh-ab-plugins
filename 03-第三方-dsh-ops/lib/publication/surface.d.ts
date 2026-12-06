/** DSH 0.2.2 definition readers. Registry diagnostics and step admission stay distinct. */
import type { ResolvedToolSet, ToolRuntime } from '../adapter/dsh/types.js';
/** Read one public definition list without schema cloning or per-name lookups. */
export declare const surfaceOf: (tools: Pick<ToolRuntime, "definitions">, scope?: object, toolSet?: ResolvedToolSet) => string;
/** Recover names from a registration-identity key. */
export declare const surfaceNames: (surface: string) => string[];
/** Omit toolSet only when inspecting registrations rather than a prepared model step. */
export declare const visibleNames: (tools: Pick<ToolRuntime, "definitions">, scope?: object, toolSet?: ResolvedToolSet) => string[];
