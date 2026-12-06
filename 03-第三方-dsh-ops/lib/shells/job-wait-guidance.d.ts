/** Conditional guidance after an observed delay; never changes execution or results. */
import type { Context } from '../adapter/dsh/types.js';
import type { ConsumerGate } from '../consumer/types.js';
export declare const JOB_WAIT_GUIDANCE = "If you are waiting for an existing host job, use job_output({ wait: true }) with its jobId instead of a separate sleep and later poll. A delay for an external service can still be appropriate when there is no host job to wait for. This hint does not mean a job is running.";
/** Only complete standalone bounded commands qualify; loops and compounds remain opaque. */
export declare function isLongStandaloneSleep(command: unknown): boolean;
export declare function mountJobWaitGuidance(ctx: Context, id: string, gate: ConsumerGate): void;
