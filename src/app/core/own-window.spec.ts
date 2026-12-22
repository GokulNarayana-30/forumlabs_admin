import { describe, expect, it, vi } from 'vitest';
import { startInOwnWindow } from './own-window';

describe('startInOwnWindow (audit A11)', () => {
  const page = () => document.implementation.createHTMLDocument();

  it('starts the admin in its own tab', () => {
    const start = vi.fn();
    startInOwnWindow({ self: window, top: window, document: page() }, start);
    expect(start).toHaveBeenCalledOnce();
  });

  it('does not start it inside another page, and says what to do', () => {
    const start = vi.fn();
    const framed = page();
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    startInOwnWindow({ self: frame.contentWindow!.self, top: window, document: framed }, start);
    frame.remove();
    expect(start).not.toHaveBeenCalled();
    expect(framed.body.textContent).toBe('Please open the Forum admin in a tab of its own.');
  });
});
