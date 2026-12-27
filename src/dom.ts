/** Finding and making the elements of the menus. */

export function element<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`missing #${id}`);
  return found as T;
}

/** A new element with these properties and children. */
export function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  properties: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children);
  return node;
}

/** One of the page's pictograms (the symbols at the top of index.html), in the colour of the text round it. */
export const pictogram = (name: string): string =>
  `<svg class="pictogram" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
