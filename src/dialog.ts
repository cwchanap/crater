/** What the dialogs that E opens in the street have in common: how they are closed, and what does not close them. */

/** Wires a dialog up, `keys` being what other keys of the game do while it is open. What it gives back is to be called each time it opens. */
export function sheetDialog(dialog: HTMLDialogElement, keys: Record<string, () => void> = {}): () => void {
  /** Whether it has had a press of its own since it opened. */
  let pressed = false;
  // the tap that opened the dialog goes on to click whatever has appeared under the finger: that chooses nothing
  dialog.addEventListener('pointerdown', () => (pressed = true), true);
  dialog.addEventListener(
    'click',
    (e) => {
      if (e.detail > 0 && !pressed) e.stopPropagation();
      else if (e.target === dialog) dialog.close();
    },
    true,
  );
  // game keys are ignored while the dialog is open, so those that open it are handled here
  const all: Record<string, () => void> = { KeyE: () => dialog.close(), ...keys };
  dialog.addEventListener('keydown', (e) => {
    if (!(e.code in all) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    e.stopPropagation();
    all[e.code]();
  });
  return () => {
    pressed = false;
  };
}
