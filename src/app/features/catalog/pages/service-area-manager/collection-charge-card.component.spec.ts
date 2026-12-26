import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '../../../../core/api/api-client.service';
import { CatalogService } from '../../services/catalog.service';
import { CollectionChargeCardComponent } from './collection-charge-card.component';

const OFF = { free_collection_from_paise: null, collection_charge_paise: null };
const ON = { free_collection_from_paise: 35000, collection_charge_paise: 5000 };

describe('CollectionChargeCardComponent', () => {
  let fixture: ComponentFixture<CollectionChargeCardComponent>;
  let catalog: {
    getCollectionCharge: ReturnType<typeof vi.fn>;
    setCollectionCharge: ReturnType<typeof vi.fn>;
  };
  let states: boolean[];

  const el = () => fixture.nativeElement as HTMLElement;
  const byId = (testId: string) => el().querySelector<HTMLElement>(`[data-testid="${testId}"]`);
  /** Lets the answer of the (fake) server arrive and draws the screen again. */
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  /** Types into a box the way staff do, so the value arrives as the number a number box gives. */
  const type = (id: string, value: string) => {
    const box = el().querySelector<HTMLInputElement>(`#${id}`)!;
    box.value = value;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const press = async (testId: string) => {
    byId(testId)!.click();
    await settle();
  };
  const open = async (first: unknown) => {
    if (first instanceof Error) catalog.getCollectionCharge.mockRejectedValueOnce(first);
    else catalog.getCollectionCharge.mockResolvedValueOnce(first);
    fixture = TestBed.createComponent(CollectionChargeCardComponent);
    fixture.componentInstance.limitOn.subscribe((on) => states.push(on));
    fixture.detectChanges();
    await settle();
  };

  beforeEach(() => {
    states = [];
    catalog = {
      getCollectionCharge: vi.fn(),
      setCollectionCharge: vi.fn().mockImplementation(async (value: unknown) => value),
    };
    TestBed.configureTestingModule({
      imports: [CollectionChargeCardComponent],
      providers: [{ provide: CatalogService, useValue: catalog }],
    });
  });

  it('off: says that the fee of each pincode applies and offers no Turn off', async () => {
    await open(OFF);
    expect(byId('collection-charge-state')?.textContent?.trim()).toBe('Off');
    expect(byId('collection-charge-rule')?.textContent).toContain("Each pincode's own fee applies");
    expect(byId('turn-off-collection-charge')).toBeNull();
    expect(states).toEqual([false]);
  });

  it('typing ₹350 and ₹50 shows the rule first, and saving sends paise', async () => {
    await open(OFF);
    type('free-from-rupees', '350');
    type('charge-rupees', '50');
    expect(byId('collection-charge-typed')?.textContent).toContain(
      'Orders below ₹350 pay ₹50 for home collection. Orders of ₹350 or more are free.',
    );
    await press('save-collection-charge');
    expect(catalog.setCollectionCharge).toHaveBeenCalledExactlyOnceWith(ON);
    expect(byId('collection-charge-state')?.textContent?.trim()).toBe('On');
    expect(byId('collection-charge-rule')?.textContent).toContain('Orders below ₹350 pay ₹50');
    expect(byId('collection-charge-typed')).toBeNull();
    expect(states).toEqual([false, true]);
  });

  it.each([
    ['no charge', '350', ''],
    ['a charge of 0', '350', '0'],
    ['a negative limit', '-350', '50'],
    ['part of a rupee', '350.5', '50'],
    ['more than ₹1,00,000', '100001', '50'],
  ])('refuses %s without calling the server', async (_name, from, charge) => {
    await open(OFF);
    type('free-from-rupees', from);
    type('charge-rupees', charge);
    await press('save-collection-charge');
    expect(catalog.setCollectionCharge).not.toHaveBeenCalled();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('whole rupees');
  });

  it('Turn off clears both amounts', async () => {
    await open(ON);
    await press('turn-off-collection-charge');
    expect(catalog.setCollectionCharge).toHaveBeenCalledExactlyOnceWith(OFF);
    expect(byId('collection-charge-state')?.textContent?.trim()).toBe('Off');
    expect(el().querySelector<HTMLInputElement>('#free-from-rupees')?.value).toBe('');
    expect(states).toEqual([true, false]);
  });

  it('a failed save keeps the saved rule on the screen and shows the reason', async () => {
    await open(ON);
    catalog.setCollectionCharge.mockRejectedValueOnce(
      new ApiClientError(403, 'forbidden', 'You do not have access to this.'),
    );
    type('charge-rupees', '80');
    await press('save-collection-charge');
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('do not have access');
    expect(byId('collection-charge-rule')?.textContent).toContain('pay ₹50');
  });

  it('a failed load never reads as "off": it offers to try again', async () => {
    await open(new Error('network'));
    expect(byId('collection-charge-state')).toBeNull();
    expect(byId('save-collection-charge')).toBeNull();
    expect(states).toEqual([]);
    catalog.getCollectionCharge.mockResolvedValueOnce(ON);
    Array.from(el().querySelectorAll('button'))
      .find((b) => b.textContent?.includes('Try again'))!
      .click();
    await settle();
    expect(byId('collection-charge-state')?.textContent?.trim()).toBe('On');
  });
});
