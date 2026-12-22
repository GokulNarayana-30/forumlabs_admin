/**
 * Starts the admin only in a window of its own (audit A11). A strange page that shows it inside itself could trick staff
 * into pressing its buttons, and GitHub Pages cannot send the header that forbids this.
 */
export function startInOwnWindow(
  win: Pick<Window, 'self' | 'top' | 'document'>,
  start: () => void,
): void {
  if (win.self === win.top) start();
  else win.document.body.textContent = 'Please open the Forum admin in a tab of its own.';
}
