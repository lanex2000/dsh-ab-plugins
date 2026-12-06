import { type IntegrationOptions } from '../consumer/options.js';
export interface CustomPreset {
    readonly options: IntegrationOptions;
}
export declare function customPresets(raw: unknown): Readonly<Record<string, CustomPreset>>;
