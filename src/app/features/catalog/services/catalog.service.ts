import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';

export interface StaffCatalogItemListItemDto {
  id: string;
  kind: string;
  code: string | null;
  name: string;
  mrp_paise: number;
  offer_price_paise: number | null;
  active: boolean;
  eligible_gender: string;
  min_age_years: number | null;
  max_age_years: number | null;
  category_ids: string[];
  is_popular: boolean;
  parameter_count: number | null;
}

export interface StaffCatalogItemDetailDto extends StaffCatalogItemListItemDto {
  description: string | null;
  preparation: string[];
  aliases: string[];
  sample_type: string | null;
  fasting_required: boolean | null;
  report_tat_hours: number | null;
}

export interface CreateCatalogItemPayload {
  kind: 'test' | 'package';
  code: string;
  name: string;
  category_ids: string[];
  price: string;
  offer_price?: string | null;
  who_can_book?: 'Everyone' | 'Women' | 'Men';
  description?: string | null;
  aliases?: string[];
  preparation?: string[];
  sample_type?: string | null;
  fasting?: string | null;
  report_time?: string | null;
  active?: boolean;
  popular?: boolean;
  tests_included?: string[];
}

export type StaffCatalogItemCreateResultDto =
  | {
      kind: 'catalog_item_created';
      item: StaffCatalogItemDetailDto;
      catalog_version: number;
      warnings?: { level: 'error' | 'warning'; field: string | null; code: string }[];
    }
  | {
      kind: 'code_exists';
      code: string;
      existing_id: string;
    };

export interface StaffCatalogVisibilityResultDto {
  kind: 'catalog_visibility_set';
  item: StaffCatalogItemDetailDto;
  changed: boolean;
  catalog_version: number;
}

export interface StaffCatalogCategoryListItemDto {
  id: string;
  name: string;
  sort_order: number;
  show_on_home: boolean;
  item_count: number;
}

export interface UpdateCatalogItemDto {
  code?: string;
  mrp_paise?: number;
  offer_price_paise?: number | null;
  category_ids?: string[];
  eligible_gender?: 'any' | 'male' | 'female';
  min_age_years?: number | null;
  max_age_years?: number | null;
  active?: boolean;
}

export interface CategoryReorderItemDto {
  id: string;
  sort_order: number;
  show_on_home: boolean;
}

export interface ReorderCategoriesPayload {
  categories: CategoryReorderItemDto[];
}

export interface StaffServiceAreaItemDto {
  pincode: string;
  area_name: string;
  serviceable: boolean;
  collection_fee_paise: number | null;
  updated_at: string;
}

/** Both null: the free limit is off and each pincode's own fee applies. */
export interface CollectionChargeDto {
  free_collection_from_paise: number | null;
  collection_charge_paise: number | null;
}

export interface UpsertServiceAreaPayload {
  area_name: string;
  serviceable: boolean;
  collection_fee_paise?: number | null;
}

// Wire shape of CatalogImportPreview / CatalogImportRow in docs/api/openapi.yaml
// (apps/api/src/catalog/import/import-plan.ts). Never invent fields here: the
// component derives its display values from these.
export type ImportSheetDto = 'tests' | 'packages' | 'service_areas';
export type ImportRowStatusDto = 'new' | 'changed' | 'unchanged' | 'error';

export interface ImportMessageDto {
  level: 'error' | 'warning';
  /** The template column the message is about, or null for the whole row. */
  field: string | null;
  code: string;
}

export interface ImportChangeDto {
  field: string;
  from: unknown;
  to: unknown;
}

export interface ImportPreviewRowDto {
  sheet: ImportSheetDto;
  row: number;
  key: string;
  status: ImportRowStatusDto;
  messages: ImportMessageDto[];
  changes: ImportChangeDto[];
}

export interface ImportCountsDto {
  new: number;
  changed: number;
  unchanged: number;
  warning: number;
  error: number;
  missing: number;
}

export interface ImportMissingItemDto {
  id: string;
  code: string | null;
  name: string;
  kind: string;
}

export interface ImportNewCategoryDto {
  name: string;
  looks_like: string | null;
}

export interface CatalogImportPreviewDto {
  kind: 'import_preview';
  import_id: string;
  file_sha256: string;
  base_version: number;
  can_apply: boolean;
  expires_at: string;
  counts: ImportCountsDto;
  rows: ImportPreviewRowDto[];
  missing_items: ImportMissingItemDto[];
  missing_pincodes: string[];
  new_categories: ImportNewCategoryDto[];
}

export interface ImportFileUnreadableDto {
  kind: 'import_file_unreadable';
  reason: string;
  sheet: string | null;
}

export type CatalogImportPreviewResultDto = CatalogImportPreviewDto | ImportFileUnreadableDto;

export interface ImportApplyOptionsDto {
  hide_missing_items?: boolean;
  unserve_missing_pincodes?: boolean;
}

export interface ImportApplyCountsDto {
  created: number;
  updated: number;
  unchanged: number;
  hidden: number;
  categories_created: number;
  service_areas_created: number;
  service_areas_updated: number;
  service_areas_unserved: number;
}

export type CatalogImportApplyResultDto =
  | {
      kind: 'import_applied';
      import_id: string;
      catalog_version: number;
      counts: ImportApplyCountsDto;
    }
  | { kind: 'import_already_applied'; import_id: string }
  | { kind: 'import_expired'; import_id: string }
  | { kind: 'import_has_errors'; import_id: string }
  | { kind: 'import_preview_stale'; import_id: string };

export function parseContentDispositionFilename(
  header: string | null,
  fallback = 'forum-catalog.xlsx',
): string {
  if (!header) return fallback;
  const starMatch = /filename\*\s*=\s*UTF-8''([^;\r\n]+)/i.exec(header);
  if (starMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(starMatch[1].trim());
      if (decoded) return decoded;
    } catch {
      // fall through to quoted filename
    }
  }
  const match = /filename\s*=\s*"?([^";\r\n]+)"?/i.exec(header);
  const raw = match?.[1]?.trim();
  return raw ? raw : fallback;
}

export interface CatalogCodePreviewItemDto {
  id: string;
  name: string;
  kind: 'test' | 'package';
  active: boolean;
  category: string | null;
  proposed_code: string;
}

export interface CatalogCodesPreviewDto {
  kind: 'catalog_codes_preview';
  base_version: number;
  items: CatalogCodePreviewItemDto[];
}

export interface CatalogCodesApplyResultDto {
  kind: 'catalog_codes_applied';
  catalog_version: number;
  applied_count: number;
  items: { id: string; code: string }[];
}

@Injectable({
  providedIn: 'root',
})
export class CatalogService {
  private readonly api = inject(ApiClient);

  async getItems(): Promise<StaffCatalogItemListItemDto[]> {
    return firstValueFrom(this.api.get<StaffCatalogItemListItemDto[]>('/staff/catalog/items'));
  }

  async getItem(id: string): Promise<StaffCatalogItemDetailDto> {
    return firstValueFrom(this.api.get<StaffCatalogItemDetailDto>(`/staff/catalog/items/${id}`));
  }

  async updateItem(id: string, patch: UpdateCatalogItemDto): Promise<StaffCatalogItemDetailDto> {
    return firstValueFrom(
      this.api.patch<StaffCatalogItemDetailDto>(`/staff/catalog/items/${id}`, patch, {
        idempotent: true,
      }),
    );
  }

  async getCategories(): Promise<StaffCatalogCategoryListItemDto[]> {
    return firstValueFrom(
      this.api.get<StaffCatalogCategoryListItemDto[]>('/staff/catalog/categories'),
    );
  }

  async reorderCategories(categories: CategoryReorderItemDto[]): Promise<{ success: true }> {
    return firstValueFrom(
      this.api.put<{ success: true }>(
        '/staff/catalog/categories/reorder',
        { categories },
        { idempotent: true },
      ),
    );
  }

  async applyMissingCodes(baseVersion: number): Promise<CatalogCodesApplyResultDto> {
    return firstValueFrom(
      this.api.post<CatalogCodesApplyResultDto>(
        '/staff/catalog/codes/apply',
        { base_version: baseVersion },
        { idempotent: true },
      ),
    );
  }

  async previewMissingCodes(): Promise<CatalogCodesPreviewDto> {
    return firstValueFrom(
      this.api.post<CatalogCodesPreviewDto>('/staff/catalog/codes/preview', {}),
    );
  }

  async downloadImportTemplate(blank = false): Promise<{ blob: Blob; filename: string }> {
    const res = await firstValueFrom(
      this.api.getBlobResponse('/staff/catalog/imports/template', {
        ...(blank ? { params: { blank: '1' } } : {}),
      }),
    );
    return {
      blob: res.body ?? new Blob(),
      filename: parseContentDispositionFilename(res.headers.get('Content-Disposition')),
    };
  }

  async uploadImportFile(file: File): Promise<CatalogImportPreviewResultDto> {
    const formData = new FormData();
    formData.append('file', file, file.name);

    return firstValueFrom(
      this.api.post<CatalogImportPreviewResultDto>('/staff/catalog/imports', formData),
    );
  }

  async applyImport(
    importId: string,
    options: ImportApplyOptionsDto,
  ): Promise<CatalogImportApplyResultDto> {
    return firstValueFrom(
      this.api.post<CatalogImportApplyResultDto>(
        `/staff/catalog/imports/${importId}/apply`,
        options,
        { idempotent: true },
      ),
    );
  }

  async createItem(payload: CreateCatalogItemPayload): Promise<StaffCatalogItemCreateResultDto> {
    return firstValueFrom(
      this.api.post<StaffCatalogItemCreateResultDto>('/staff/catalog/items', payload, {
        idempotent: true,
      }),
    );
  }

  async setVisibility(id: string, active: boolean): Promise<StaffCatalogVisibilityResultDto> {
    return firstValueFrom(
      this.api.patch<StaffCatalogVisibilityResultDto>(
        `/staff/catalog/items/${encodeURIComponent(id)}/visibility`,
        { active },
        { idempotent: true },
      ),
    );
  }

  async getCollectionCharge(): Promise<CollectionChargeDto> {
    return firstValueFrom(this.api.get<CollectionChargeDto>('/staff/catalog/collection-charge'));
  }

  async setCollectionCharge(value: CollectionChargeDto): Promise<CollectionChargeDto> {
    return firstValueFrom(
      this.api.put<CollectionChargeDto>('/staff/catalog/collection-charge', value, {
        idempotent: true,
      }),
    );
  }

  async getServiceAreas(): Promise<StaffServiceAreaItemDto[]> {
    return firstValueFrom(this.api.get<StaffServiceAreaItemDto[]>('/staff/catalog/service-areas'));
  }

  async removeServiceArea(pincode: string): Promise<StaffServiceAreaItemDto> {
    return firstValueFrom(
      this.api.delete<StaffServiceAreaItemDto>(
        `/staff/catalog/service-areas/${encodeURIComponent(pincode)}`,
        // The shared client only adds a key to requests with a body: one fresh key per click is enough here,
        // because a repeat of a removal that already happened answers 404, which the screen shows as "already removed".
        { headers: { 'Idempotency-Key': crypto.randomUUID() } },
      ),
    );
  }

  async upsertServiceArea(
    pincode: string,
    payload: UpsertServiceAreaPayload,
  ): Promise<StaffServiceAreaItemDto> {
    return firstValueFrom(
      this.api.put<StaffServiceAreaItemDto>(
        `/staff/catalog/service-areas/${encodeURIComponent(pincode)}`,
        payload,
        { idempotent: true },
      ),
    );
  }
}
