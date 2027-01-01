import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/api/api-client.service';

export interface HomeListItem {
  id: string;
  name: string;
  /** The app leaves out one that is hidden in the catalog. */
  active: boolean;
}

export interface HomeLists {
  version: string;
  popular: HomeListItem[];
  top_tests: HomeListItem[];
  popular_searches: string[];
}

export type FaqTopic = 'booking' | 'payment' | 'collection' | 'reports';

export interface Faq {
  id: string;
  topic: FaqTopic;
  question: string;
  answer: string;
  active: boolean;
}

export interface Faqs {
  version: string;
  faqs: Faq[];
}

export interface PrepGuide {
  id: string;
  title: string;
  summary: string;
  items: string[];
  active: boolean;
}

export interface PrepGuides {
  version: string;
  guides: PrepGuide[];
}

export interface CatalogChoice {
  id: string;
  name: string;
  kind: 'test' | 'package';
}

/** What the customer app shows on Home and under Help. A list is saved as a whole, with the version it was opened in. */
@Injectable({ providedIn: 'root' })
export class ContentService {
  private readonly api = inject(ApiClient);

  getHomeLists(): Promise<HomeLists> {
    return firstValueFrom(this.api.get<HomeLists>('/staff/content/home-lists'));
  }

  saveHomeLists({ popular, top_tests, ...rest }: HomeLists): Promise<HomeLists> {
    const ids = (items: HomeListItem[]) => items.map((item) => item.id);
    return this.save('home-lists', { ...rest, popular: ids(popular), top_tests: ids(top_tests) });
  }

  getFaqs(): Promise<Faqs> {
    return firstValueFrom(this.api.get<Faqs>('/staff/content/faqs'));
  }

  saveFaqs(faqs: Faqs): Promise<Faqs> {
    return this.save('faqs', faqs);
  }

  getPrepGuides(): Promise<PrepGuides> {
    return firstValueFrom(this.api.get<PrepGuides>('/staff/content/prep-guides'));
  }

  savePrepGuides(guides: PrepGuides): Promise<PrepGuides> {
    return this.save('prep-guides', guides);
  }

  /** What is on sale now. The open address: marketing staff may not read the staff catalog. */
  getCatalog(): Promise<CatalogChoice[]> {
    return firstValueFrom(this.api.get<CatalogChoice[]>('/catalog/items'));
  }

  /** How many tests and packages a customer finds with these words. */
  async countResults(words: string): Promise<number> {
    const { tests, packages } = await firstValueFrom(
      this.api.get<{ tests: unknown[]; packages: unknown[] }>('/catalog/search', {
        params: { query: words },
      }),
    );
    return tests.length + packages.length;
  }

  private save<T>(list: string, body: object): Promise<T> {
    return firstValueFrom(this.api.put<T>(`/staff/content/${list}`, body, { idempotent: true }));
  }
}
