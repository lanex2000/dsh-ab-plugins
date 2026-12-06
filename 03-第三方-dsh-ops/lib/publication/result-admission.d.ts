/** Public execution events prove a live run_code parent, not merely a truthy token. */
import type { Context, ToolRunContext } from '../adapter/dsh/types.js';
export declare function acquireResultAdmission(ctx: Context): {
    authorize(exec: ToolRunContext): Promise<(() => boolean) | undefined>;
    dispose(): void;
};
