import type { Plugin } from 'vite';
import { type DirectivesConfig } from './pluginScript.ts';
export type { DirectivesConfig };
export default function directivesPlugin(partial?: Partial<DirectivesConfig>): Plugin;
