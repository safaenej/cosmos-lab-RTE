/* What this edition contains: the general engine only. */
import type { Models } from './types.js';
import type { CalcInput, Highlight, Rows } from './display/page-calc.js';

export const models: Models | null = null;
export const showReference: ((o: CalcInput, rows: Rows, v: Highlight) => void) | null = null;
export const sources: [file: string, start: string][] = [];
