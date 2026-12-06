/** Scoped replacement controller. Missing counterparts always leave official tools available. */
import type { Context } from '../adapter/dsh/types.js';
import type { PublicationGate } from './types.js';
/** Product-independent mapping; publication and replacement remain separate choices. */
export interface ReplacementPublication {
    id: string;
    targets: ReadonlyMap<string, string>;
    gate: PublicationGate;
    keepOfficial(): boolean;
}
/** Select the official fallback and its counterpart in the same host resolve. */
export declare function mountReplacements(root: Context, publication: ReplacementPublication): void;
