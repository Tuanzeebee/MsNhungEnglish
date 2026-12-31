import type { Schemas } from './api';

export type Level = Schemas['VocabLevel']; // '' = not set
export const LEVELS: Level[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
