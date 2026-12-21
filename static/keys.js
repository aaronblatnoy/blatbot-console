// Focus from the keyboard shows one quiet neutral edge; a click or a tap shows none (the owner, 2026-12-21: "you need
// to have some kind of lint that forbids these stupid blue outlines"). Rather than leave "from the keyboard" to each
// browser's guess, the root carries data-keyboard from the moment Tab or an arrow key is pressed until the next
// pointer press; frame.css draws the edge only under it. Held by tests/no-blue-outline.test.mjs.
(() => {
  const root = document.documentElement;
  const KEYS = new Set(['Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
  addEventListener('keydown', event => { if (KEYS.has(event.key)) root.setAttribute('data-keyboard', ''); }, true);
  addEventListener('pointerdown', () => root.removeAttribute('data-keyboard'), true);
})();
