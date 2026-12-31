/** The settings, which Esc opens in the walk. What a setting does is the business of whatever it sets: the sound's is in sound.ts. */
import { sheetDialog } from './dialog';
import { element } from './dom';

export class SettingsPanel {
  private readonly dialog = element<HTMLDialogElement>('settings');
  private readonly opened: () => void;

  /** `opening` hands the keyboard and mouse over to the dialog, `closed` takes them back. */
  constructor(private readonly on: { opening(): void; closed(): void }) {
    const { dialog } = this;
    element('settings-close').addEventListener('click', () => dialog.close());
    this.opened = sheetDialog(dialog);
    dialog.addEventListener('close', () => on.closed());
  }

  get open(): boolean {
    return this.dialog.open;
  }

  show(): void {
    if (this.open) return;
    this.on.opening();
    this.opened();
    this.dialog.showModal();
  }
}
