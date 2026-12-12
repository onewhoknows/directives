export type Directive = {
    name: string;
    filePath: string;
};
export type DirectivesConfig = {
    include: string[];
    exclude: string[];
    outDir: string;
    external: Record<string, string[]>;
};
export declare const defaultConfig: DirectivesConfig;
export declare function resolveConfig(partial?: Partial<DirectivesConfig>): DirectivesConfig;
export declare function findDirectives(srcDir: string, exclude: string[]): Directive[];
export declare function collectDirectives(cfg: DirectivesConfig, cwd?: string): Directive[];
export declare function writeGeneratedFiles(ds: Directive[], cfg: DirectivesConfig, cwd?: string): void;
export declare function generate(cfg: DirectivesConfig, cwd?: string): Directive[];
//# sourceMappingURL=pluginScript.d.ts.map