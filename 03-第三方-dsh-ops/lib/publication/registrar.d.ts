/** Source-layer publication only; no provider or projection policy lives here. */
import type { Agent, Context, ToolDefinition, ToolRunContext, ToolActivationContext } from '../adapter/dsh/types.js';
export interface PublicationGrant {
    readonly consumer: object;
    readonly agent: Agent;
    readonly token: object;
    /** Captured at grant creation; changing entitlement/token requires revoke + grant. */
    readonly entitled: boolean;
    dispatch(args: unknown, exec: ToolRunContext): Promise<unknown>;
    /** Presentation may only narrow this captured grant; it never chooses dispatch. */
    present?(activation: ToolActivationContext): boolean | Promise<boolean>;
    cancel?(): void;
}
export interface PublicationLease {
    grant(grant: PublicationGrant): () => void;
    ready(): Promise<void>;
    dispose(): void;
}
type Canonical = Omit<ToolDefinition, 'name' | 'execute'>;
/** Reuse the source registration's exact decision for a conditional official fallback. */
export declare function publicationAdmission(tool: ToolDefinition): ((activation: ToolActivationContext) => Promise<boolean>) | undefined;
/** Exact live source identity; a matching name or output contract grants nothing. */
export declare function ownsPublication(ctx: Context, tool: ToolDefinition): boolean;
/**
 * Acquire under a stable plugin-owned scoped context, whose lifetime must cover
 * every consumer. All acquires for a scope/name must share that owner context
 * and canonical object. Only explicit grant membership changes rotate identity.
 *
 * Entitlement and dispatch are snapshotted on grant insertion. There are no live
 * positive predicates: narrowing or transferring authority requires explicit
 * revocation and regrant, rotating the definition outside step preparation.
 * A source discovered in this lifecycle permanently suppresses fallback.
 * Descendant leases share the ancestor source owner and its single definition.
 * Same-layer foreign insertion still fails at the host's duplicate check before
 * tools/change; transparent takeover of that case is deliberately unsupported.
 */
export declare function acquire(ctx: Context, scope: object | undefined, name: string, canonical: Canonical): Promise<PublicationLease>;
export {};
