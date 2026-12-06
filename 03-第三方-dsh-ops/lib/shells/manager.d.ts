export interface BashRuntimeOptions {
    env?: NodeJS.ProcessEnv;
    platform?: NodeJS.Platform;
    arch?: string;
}
export interface ManagedBashVersion {
    directory: string;
    version: string;
    owned: boolean;
    sha256?: string;
    backend?: 'niubash';
}
export interface BashRemovalOptions {
    env?: NodeJS.ProcessEnv;
    yes?: boolean;
    dryRun?: boolean;
}
export declare function managedBashInventory({ env }?: BashRuntimeOptions): ManagedBashVersion[];
/** Reports first; deletes only receipt-marked version directories after explicit operator confirmation. */
export declare function removeManagedBash({ env, yes, dryRun }?: BashRemovalOptions): {
    action: 'removed' | 'preview';
    versions: ManagedBashVersion[];
    kept: ManagedBashVersion[];
};
/** Only actual Git install layouts; no PATH launcher, WSL, shim or implicit shell switch. */
export declare function gitBashCandidates({ env, platform }?: BashRuntimeOptions): string[];
/** One explicit executor choice: the default Niubash rung, or a concrete Git Bash/MSYS executable. */
export type BashSelectionSource = 'niubash' | 'git';
/** What a selection resolves to, before the operator saves it to the row config. */
export interface BashSelection {
    source: BashSelectionSource;
    /** The executable the choice resolves to, when one is installed. */
    file?: string;
    /** Whether saving means removing the explicit `bashPath` (the default rung). */
    clear: boolean;
    engine: 'niubash' | 'msys';
    detail: string;
    restriction: string;
}
export interface BashSelectionOptions extends BashRuntimeOptions {
    path?: string;
}
/**
 * Validate one operator choice against the payloads this deployment actually has.
 * Nothing is written: the row config editor owns persisting and remounting it.
 * @param source - the default Niubash rung or an explicit executable.
 * @param options - environment, platform and the explicit path for `git`.
 * @returns the resolved selection, or throws with an actionable reason.
 */
export declare function selectBashRuntime(source: BashSelectionSource, options?: BashSelectionOptions): BashSelection;
/** The engine behind one resolved executable, for the operator pages and reports. */
export declare function bashEngine(file: string | undefined): 'niubash' | 'msys' | 'none';
