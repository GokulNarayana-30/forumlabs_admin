import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { StaffStateService } from '../app/core/state/staff-state.service';
import { ContentService } from '../app/features/content/content.service';

/** Opens one of the pages "Home & help texts" over a pretended server, and uses it the way staff do: by what they can read. */
export async function openContentPage<C>(
  page: Type<C>,
  service: Partial<Record<keyof ContentService, unknown>>,
  roles: string[] = ['super_admin'],
) {
  const hasRole = (...wanted: string[]) =>
    roles.includes('super_admin') || wanted.some((role) => roles.includes(role));
  TestBed.configureTestingModule({
    imports: [page],
    providers: [
      provideRouter([]),
      { provide: ContentService, useValue: service },
      { provide: StaffStateService, useValue: { hasRole } },
    ],
  });
  const fixture = TestBed.createComponent(page);
  const el = fixture.nativeElement as HTMLElement;
  // In the page itself, as the focus goes only to an element that is really there.
  document.body.appendChild(el);
  const settle = async () => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  await settle();

  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const nameOf = (node: Element) => node.getAttribute('aria-label') ?? text(node);
  const button = (name: string, within: Element = el) =>
    [...within.querySelectorAll('button')].find((node) => nameOf(node) === name);
  const part = (heading: string) =>
    [...el.querySelectorAll('h2')]
      .find((node) => text(node) === heading)!
      .closest<HTMLElement>('section, app-item-list')!;
  const field = (label: string) =>
    el.querySelector<HTMLInputElement>(
      `#${CSS.escape([...el.querySelectorAll('label')].find((node) => text(node) === label)!.htmlFor)}`,
    )!;
  return {
    el,
    page: fixture.componentInstance,
    settle,
    button,
    part,
    field,
    /** The rows of one part: the name, and the note when there is one. */
    rows: (heading: string) =>
      [...part(heading).querySelectorAll('app-content-row')].map((row) =>
        [row.querySelector('span'), row.querySelector('ui-tag')]
          .filter((node) => node !== null)
          .map(text)
          .join(' | '),
      ),
    message: () => text(el.querySelector('[role="alert"], [role="status"]')),
    hasUnsaved: () => el.querySelector('[data-testid="save-bar"]') !== null,
    press: async (name: string, within?: Element) => {
      const node = button(name, within);
      if (!node) throw new Error(`There is no button "${name}".`);
      node.click();
      await settle();
    },
    /** Letter by letter and fast: the page is not drawn again in between. */
    type: async (label: string, value: string) => {
      const node = field(label);
      for (let letters = Math.min(1, value.length); letters <= value.length; letters++) {
        node.value = value.slice(0, letters);
        node.dispatchEvent(new Event('input'));
      }
      await settle();
    },
    choose: async (label: string, value: string) => {
      const node = field(label);
      node.value = value;
      node.dispatchEvent(new Event('change'));
      await settle();
    },
    /** Presses again before the page is drawn again. */
    doublePress: async (name: string, within?: Element) => {
      const node = button(name, within)!;
      for (const detail of [1, 2]) {
        node.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));
      }
      await settle();
    },
  };
}

/** The answer of staff to the next question of the page. */
export function answer(yes: boolean) {
  return vi.spyOn(window, 'confirm').mockReturnValue(yes);
}
