/** The agent's scoped context outlives all publication consumer leases. */
import type { Agent } from '../adapter/dsh/types.js';
import type { FileToolName } from '../capabilities/registry.js';
export declare function acquirePtcFile(agent: Agent, api: FileToolName): Promise<PublicationLease>;
import type { NativeRuntimeConfig } from '../projections/native/runtime.js';
import type { PublicationLease } from './registrar.js';
export declare const SHARED_FILE_APIS: readonly ["inspect_local_file", "replace", "write_file", "edit_file", "copy", "move", "remove", "stat", "grep", "glob", "read_files", "diff", "read_table", "read_docx", "read_pdf", "result"];
export declare function isSharedFileApi(api: string): api is typeof SHARED_FILE_APIS[number];
type SharedApi = typeof SHARED_FILE_APIS[number];
/**
 * Acquire one shared Native/PTC file publication lease.
 * @param agent - the agent scope the lease belongs to.
 * @param api - the shared file API to publish.
 * @param config - the worker/runtime configuration of the shared source.
 * @returns the publication lease.
 */
export declare function acquireSharedFile(agent: Agent, api: SharedApi, config: NativeRuntimeConfig): Promise<PublicationLease>;
export {};
