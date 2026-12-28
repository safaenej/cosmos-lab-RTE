/* Short access to the elements of index.html. */
export const $ = <T extends Element = HTMLElement>(id: string): T => document.getElementById(id) as unknown as T;
export const input = (id: string): HTMLInputElement => $<HTMLInputElement>(id);
export const button = (id: string): HTMLButtonElement => $<HTMLButtonElement>(id);
export const select = (id: string): HTMLSelectElement => $<HTMLSelectElement>(id);
export const all = (css: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(css)];
