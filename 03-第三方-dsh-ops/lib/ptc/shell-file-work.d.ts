/** Conservative literal-shell classifier: stdin filters are not file access. */
export declare function shellFileWork(command: string): boolean;
/** Only inspect a literal command property belonging to an actual shell call. */
export declare function literalShellFileWork(code: string, callEnd: number): boolean;
