import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CouponScopeComponent } from './coupon-scope.component';

describe('CouponScopeComponent', () => {
  let fixture: ComponentFixture<CouponScopeComponent>;
  let picker: CouponScopeComponent;
  const catalog = {
    categories: [
      { id: 'cat-heart', name: 'Heart' },
      { id: 'cat-kidney', name: 'Kidney' },
    ],
    items: [
      { id: 't-free', name: 'Free vitamin panel', kind: 'package', category_ids: [] },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `t-${i}`,
        name: `Vitamin ${i}`,
        kind: 'test',
        category_ids: [],
      })),
    ],
  };
  const page = () => fixture.nativeElement as HTMLElement;
  const type = (text: string) => {
    const box = page().querySelector<HTMLInputElement>('#coupon-test-search')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const press = (text: string) => {
    const button = [...page().querySelectorAll('button')].find(
      (b) => b.textContent!.includes(text) || b.getAttribute('aria-label') === text,
    );
    button!.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    fixture = TestBed.createComponent(CouponScopeComponent);
    picker = fixture.componentInstance;
    fixture.componentRef.setInput('catalog', catalog);
    fixture.detectChanges();
  });

  it('finds tests by name, best matches first, and says when there are more', () => {
    expect(page().textContent).not.toContain('Vitamin 0');
    type('VITAMIN');
    const names = [...page().querySelectorAll('li button span:first-child')].map((e) =>
      e.textContent!.trim(),
    );
    expect(names).toEqual(Array.from({ length: 8 }, (_, i) => `Vitamin ${i}`));
    expect(page().textContent).toContain('2 more. Type more of the name.');
    type('free');
    expect(page().textContent).toContain('Free vitamin panel');
    expect(page().textContent).toContain('Package');
    type('zinc');
    expect(page().textContent).toContain('Nothing else on sale has this name.');
  });

  it('adds and removes a test, and offers only what is not chosen yet', () => {
    type('vitamin 3');
    press('Vitamin 3');
    expect(picker.itemIds()).toEqual(['t-3']);
    expect(page().querySelector('[data-testid="chosen-items"]')!.textContent).toContain(
      'Vitamin 3',
    );
    expect(page().textContent).toContain('Nothing else on sale has this name.');
    press('Remove Vitamin 3');
    expect(picker.itemIds()).toEqual([]);
  });

  it('ticks and unticks a category without touching the chosen tests', () => {
    fixture.componentRef.setInput('itemIds', ['t-1']);
    fixture.componentRef.setInput('categoryIds', ['cat-kidney']);
    fixture.detectChanges();
    const boxes = page().querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    expect([...boxes].map((b) => b.checked)).toEqual([false, true]);
    boxes[0].click();
    boxes[1].click();
    expect(picker.categoryIds()).toEqual(['cat-heart']);
    expect(picker.itemIds()).toEqual(['t-1']);
  });

  it('keeps what is not sold any more, by its id, until somebody takes it out', () => {
    fixture.componentRef.setInput('itemIds', ['pkg-old']);
    fixture.componentRef.setInput('categoryIds', ['cat-old']);
    fixture.detectChanges();
    expect(page().textContent).toContain('pkg-old (not sold now)');
    expect(page().textContent).toContain('cat-old (not sold now)');
    press('Remove pkg-old (not sold now)');
    expect(picker.itemIds()).toEqual([]);
    expect(picker.categoryIds()).toEqual(['cat-old']);
  });

  it('does not call a test unsold while the names are not loaded', () => {
    fixture.componentRef.setInput('catalog', null);
    fixture.componentRef.setInput('itemIds', ['t-1']);
    fixture.detectChanges();
    expect(page().textContent).toContain('t-1');
    expect(page().textContent).not.toContain('not sold now');
  });
});
