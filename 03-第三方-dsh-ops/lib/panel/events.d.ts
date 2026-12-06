import type { PanelConfig, CaptureEvent } from './types.js';
/**
 * Project one session event onto the bounded append-log record. An event this
 * module does not recognise is still recorded by type, so a newer harness shows
 * up in the document instead of vanishing.
 * @returns {object|undefined} the projected record, or undefined when it is unusable.
 */
export declare function projectEvent(event: unknown, config?: PanelConfig): CaptureEvent | undefined;
