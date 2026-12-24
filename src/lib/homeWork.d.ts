type Item = Record<string, unknown>;
export type HomeWork = { covers: Item[]; drawings: Item[]; coverCount: number; drawingCount: number };
export function splitName(name: unknown): string[];
export function pickHomeWork(content: { editorial?: Item[]; sketches?: Item[] }): HomeWork;
export function pickHomeObjects(projects: Item[], heroId?: unknown): Item[];
export function homeShellHtml(profile: Item, projects: Item[], work: HomeWork): string;
