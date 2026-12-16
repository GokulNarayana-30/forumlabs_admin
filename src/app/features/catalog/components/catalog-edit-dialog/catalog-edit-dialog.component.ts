import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CatalogService,
  StaffCatalogCategoryListItemDto,
  StaffCatalogItemListItemDto,
} from '../../services/catalog.service';
import { errorText } from '../../../../core/api/error-text';

@Component({
  selector: 'app-catalog-edit-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './catalog-edit-dialog.component.html',
})
export class CatalogEditDialogComponent implements OnChanges {
  private readonly catalogService = inject(CatalogService);

  @Input() item: StaffCatalogItemListItemDto | null = null;
  @Input() categories: StaffCatalogCategoryListItemDto[] = [];
  @Input() visible = false;
  @Output() readonly visibleChange = new EventEmitter<boolean>();
  @Output() readonly saved = new EventEmitter<void>();

  readonly codeInput = signal<string>('');
  readonly mrpRupees = signal<number>(0);
  readonly offerPriceRupees = signal<number | null>(null);
  readonly eligibleGender = signal<'any' | 'male' | 'female'>('any');
  readonly minAgeYears = signal<number | null>(null);
  readonly maxAgeYears = signal<number | null>(null);
  readonly selectedCategoryIds = signal<string[]>([]);
  readonly active = signal<boolean>(true);

  readonly isSubmitting = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['visible'] && this.visible && this.item) {
      this.initForm();
    }
  }

  initForm(): void {
    if (!this.item) return;
    this.errorMessage.set('');
    this.codeInput.set(this.item.code ?? '');
    this.mrpRupees.set(this.item.mrp_paise / 100);
    this.offerPriceRupees.set(
      this.item.offer_price_paise !== null ? this.item.offer_price_paise / 100 : null,
    );
    this.eligibleGender.set((this.item.eligible_gender as 'any' | 'male' | 'female') || 'any');
    this.minAgeYears.set(this.item.min_age_years);
    this.maxAgeYears.set(this.item.max_age_years);
    this.selectedCategoryIds.set([...this.item.category_ids]);
    this.active.set(this.item.active);
  }

  toggleCategory(categoryId: string): void {
    const current = this.selectedCategoryIds();
    if (current.includes(categoryId)) {
      this.selectedCategoryIds.set(current.filter((id) => id !== categoryId));
    } else {
      this.selectedCategoryIds.set([...current, categoryId]);
    }
  }

  close(): void {
    this.visible = false;
    this.visibleChange.emit(false);
    this.errorMessage.set('');
  }

  async onSubmit(): Promise<void> {
    if (!this.item) return;

    this.errorMessage.set('');

    const mrp = this.mrpRupees();
    const offer = this.offerPriceRupees();
    const minAge = this.minAgeYears();
    const maxAge = this.maxAgeYears();
    const currentCode = (this.item.code ?? '').trim().toUpperCase();
    const nextCode = this.codeInput().trim().toUpperCase();
    const codeChanged = nextCode !== currentCode;

    if (codeChanged) {
      if (nextCode === '') {
        this.errorMessage.set('Code cannot be empty once set.');
        return;
      }
      if (!/^[A-Z0-9-]{1,40}$/.test(nextCode)) {
        this.errorMessage.set('Code must be 1 to 40 letters, numbers or hyphens.');
        return;
      }
    }

    if (mrp <= 0) {
      this.errorMessage.set('MRP must be greater than 0.');
      return;
    }

    if (offer !== null && offer > mrp) {
      this.errorMessage.set('Offer price cannot exceed MRP.');
      return;
    }

    if (minAge !== null && maxAge !== null && minAge > maxAge) {
      this.errorMessage.set('Minimum age cannot exceed maximum age.');
      return;
    }

    this.isSubmitting.set(true);

    try {
      await this.catalogService.updateItem(this.item.id, {
        ...(codeChanged ? { code: nextCode } : {}),
        mrp_paise: Math.round(mrp * 100),
        offer_price_paise: offer !== null ? Math.round(offer * 100) : null,
        eligible_gender: this.eligibleGender(),
        min_age_years: minAge,
        max_age_years: maxAge,
        category_ids: this.selectedCategoryIds(),
        active: this.active(),
      });

      this.saved.emit();
      this.close();
    } catch (err: unknown) {
      const message = errorText(err, 'Failed to update item');
      this.errorMessage.set(message);

      try {
        const fresh = await this.catalogService.getItem(this.item.id);
        this.codeInput.set(fresh.code ?? '');
        this.mrpRupees.set(fresh.mrp_paise / 100);
        this.offerPriceRupees.set(
          fresh.offer_price_paise !== null ? fresh.offer_price_paise / 100 : null,
        );
        this.eligibleGender.set((fresh.eligible_gender as 'any' | 'male' | 'female') || 'any');
        this.minAgeYears.set(fresh.min_age_years);
        this.maxAgeYears.set(fresh.max_age_years);
        this.selectedCategoryIds.set([...fresh.category_ids]);
        this.active.set(fresh.active);
      } catch {
        this.initForm();
      }
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
