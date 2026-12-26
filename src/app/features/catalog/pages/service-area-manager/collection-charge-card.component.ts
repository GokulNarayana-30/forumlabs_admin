import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { errorText } from '../../../../core/api/error-text';
import { formatInr } from '../../../marketing/inr';
import { CatalogService, CollectionChargeDto } from '../../services/catalog.service';

/** What a number box gives: a number, or null while it is empty. */
type Rupees = number | null;

const MAX_RUPEES = 100_000;
const isAmount = (rupees: Rupees): rupees is number =>
  rupees !== null && Number.isInteger(rupees) && rupees >= 1 && rupees <= MAX_RUPEES;
const toRupees = (paise: number | null): Rupees => (paise === null ? null : paise / 100);

/**
 * The order amount from which home collection is free and the one charge below it, the same at every served
 * pincode (owner, 2026-12-25). Off until both amounts are saved; then each pincode's own fee is not used.
 */
@Component({
  selector: 'app-collection-charge-card',
  imports: [FormsModule],
  templateUrl: './collection-charge-card.component.html',
  // The page puts space between block elements only.
  host: { class: 'block' },
})
export class CollectionChargeCardComponent implements OnInit {
  private readonly catalogService = inject(CatalogService);

  /** Whether the limit is on, after every load and save. */
  readonly limitOn = output<boolean>();

  /** Null until it is loaded: an unknown setting is never shown as "off". */
  readonly saved = signal<CollectionChargeDto | null>(null);
  readonly freeFromRupees = signal<Rupees>(null);
  readonly chargeRupees = signal<Rupees>(null);
  readonly isBusy = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  readonly isOn = computed(() => this.saved()?.free_collection_from_paise != null);
  readonly savedRule = computed(() => {
    const s = this.saved();
    return s?.free_collection_from_paise != null && s.collection_charge_paise != null
      ? this.rule(s.free_collection_from_paise, s.collection_charge_paise)
      : '';
  });
  /** The rule as typed, while it differs from the saved one. */
  readonly typedRule = computed(() => {
    const [from, charge] = [this.freeFromRupees(), this.chargeRupees()];
    if (!isAmount(from) || !isAmount(charge)) return '';
    const rule = this.rule(from * 100, charge * 100);
    return rule === this.savedRule() ? '' : rule;
  });

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    await this.run('Could not load the free collection limit', async () => {
      this.show(await this.catalogService.getCollectionCharge());
    });
  }

  async save(): Promise<void> {
    const [from, charge] = [this.freeFromRupees(), this.chargeRupees()];
    this.successMessage.set('');
    if (!isAmount(from) || !isAmount(charge)) {
      this.errorMessage.set('Enter both amounts in whole rupees, from ₹1 to ₹1,00,000.');
      return;
    }
    await this.store(
      { free_collection_from_paise: from * 100, collection_charge_paise: charge * 100 },
      'Saved. New bookings follow this rule.',
    );
  }

  async turnOff(): Promise<void> {
    await this.store(
      { free_collection_from_paise: null, collection_charge_paise: null },
      "The free limit is off. Each pincode's own fee applies again.",
    );
  }

  private async store(value: CollectionChargeDto, done: string): Promise<void> {
    await this.run('Could not save the free collection limit', async () => {
      this.show(await this.catalogService.setCollectionCharge(value));
      this.successMessage.set(done);
    });
  }

  private show(value: CollectionChargeDto): void {
    this.saved.set(value);
    this.freeFromRupees.set(toRupees(value.free_collection_from_paise));
    this.chargeRupees.set(toRupees(value.collection_charge_paise));
    this.limitOn.emit(this.isOn());
  }

  private async run(failure: string, work: () => Promise<void>): Promise<void> {
    if (this.isBusy()) return;
    this.isBusy.set(true);
    this.errorMessage.set('');
    this.successMessage.set('');
    try {
      await work();
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, failure));
    } finally {
      this.isBusy.set(false);
    }
  }

  private rule(fromPaise: number, chargePaise: number): string {
    const from = formatInr(fromPaise);
    return `Orders below ${from} pay ${formatInr(chargePaise)} for home collection. Orders of ${from} or more are free.`;
  }
}
