import type { ToolDefinition } from '../../adapter/dsh/types.js';
import type { FileToolName } from '../../capabilities/registry.js';
import { PARAMETERS, DESCRIPTIONS, OUTPUT } from '../../capabilities/file.js';
export { FILE_TOOLS } from '../../capabilities/registry.js';
export { PARAMETERS, DESCRIPTIONS, OUTPUT };
export { normalizeArguments } from '../../capabilities/arguments.js';
export declare function definition(rawName: FileToolName, execute: ToolDefinition['execute']): ToolDefinition;
