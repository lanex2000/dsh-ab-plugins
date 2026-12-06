import { presetOf, hasPresetRegistry } from '../consumer/identity.js';
import { MODE_IDS, MODE_PRESET } from './types.js';
const modes = new Map(MODE_IDS.map(mode => [MODE_PRESET[mode], mode]));
export function modeOf(ctx, agent) {
    const preset = presetOf(ctx, agent);
    // 2026-11-19 女仆长补：本机 bmpt 自定义预设按 ptc 处理，否则 ops 在 BMPT 下恒不挂工具
    return preset === undefined ? (hasPresetRegistry(ctx) ? undefined : 'standard') : modes.get(preset === 'bmpt' ? 'ptc' : preset);
}
