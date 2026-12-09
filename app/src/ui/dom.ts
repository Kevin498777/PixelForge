type Attrs = Record<string, string | number | boolean>;

/** Small element factory: el('button', { class: 'x', title: 'y' }, 'Texto'). */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Attrs = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === false) continue;
    node.setAttribute(name, value === true ? '' : String(value));
  }
  node.append(...children);
  return node;
}

/** Button with an accessible name and a tooltip that names its shortcut. */
export function iconButton(
  label: string,
  shortcut: string | null,
  content: string,
  onClick: () => void,
): HTMLButtonElement {
  const title = shortcut ? `${label} (${shortcut})` : label;
  const button = el('button', { type: 'button', class: 'icon-button', title, 'aria-label': title });
  button.innerHTML = content;
  button.addEventListener('click', onClick);
  return button;
}

/** CSS background showing a (possibly translucent) color over a checkerboard. */
export function swatchBackground(hex: string): string {
  return `linear-gradient(${hex}, ${hex}), repeating-conic-gradient(#888 0% 25%, #ccc 0% 50%) 0 0 / 10px 10px`;
}
