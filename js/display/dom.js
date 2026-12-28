/* Short access to the elements of index.html. */
export const $ = (id) => document.getElementById(id);
export const input = (id) => $(id);
export const button = (id) => $(id);
export const select = (id) => $(id);
export const all = (css) => [...document.querySelectorAll(css)];
