import { computed, signal } from '@angular/core';
import { ApiClientError } from '../../core/api/api-client.service';
import { errorText } from '../../core/api/error-text';

interface ContentCalls<T> {
  load(): Promise<T>;
  save(value: T): Promise<T>;
  /** What has to be put right before it can be saved; empty when nothing is wrong. */
  problem?(value: T): string;
  /** The name of the entry that the server refuses, for example of faqs, 2. */
  refused?(value: T, list: string, index: number): string;
}

/** A list that staff open, change on the page and save as a whole. Nothing of it reaches the app before Save. */
export class EditedContent<T extends { version: string }> {
  private readonly stored = signal<T | null>(null);
  private readonly edited = signal<T | null>(null);
  readonly value = this.edited.asReadonly();
  readonly isChanged = computed(
    () => JSON.stringify(this.edited()) !== JSON.stringify(this.stored()),
  );
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  /** Somebody else saved in the meantime: only loading again helps. */
  readonly isOutdated = signal(false);

  constructor(private readonly calls: ContentCalls<T>) {}

  async load(): Promise<void> {
    this.isLoading.set(true);
    this.clearMessages();
    try {
      this.show(await this.calls.load());
    } catch (err: unknown) {
      this.error.set(errorText(err, 'Could not load this page'));
    } finally {
      this.isLoading.set(false);
    }
  }

  change(patch: Partial<T>): void {
    this.edited.update((value) => value && { ...value, ...patch });
    this.success.set('');
  }

  async save(): Promise<void> {
    const value = this.edited();
    if (!value || this.isSaving()) return;
    this.clearMessages();
    this.error.set(this.calls.problem?.(value) ?? '');
    if (this.error()) return;
    this.isSaving.set(true);
    try {
      this.show(await this.calls.save(value));
      this.success.set('Saved. Customers see it the next time they open the app.');
    } catch (err: unknown) {
      this.isOutdated.set(err instanceof ApiClientError && err.code === 'content_changed');
      this.error.set(this.nameRefused(value, err) + errorText(err, 'Could not save the changes'));
    } finally {
      this.isSaving.set(false);
    }
  }

  undo(): void {
    if (!window.confirm('Undo all changes since the last save?')) return;
    this.clearMessages();
    this.edited.set(this.stored());
  }

  canLeave(): boolean {
    return (
      !this.isChanged() ||
      window.confirm('Your changes are not saved. Leave this page and lose them?')
    );
  }

  private show(value: T): void {
    this.stored.set(value);
    this.edited.set(value);
  }

  private clearMessages(): void {
    this.error.set('');
    this.success.set('');
    this.isOutdated.set(false);
  }

  /** The server names a place such as faqs.2.answer; staff know the entry by its text. */
  private nameRefused(value: T, err: unknown): string {
    const fields = err instanceof ApiClientError ? err.details?.['fields'] : undefined;
    const [list, index] = (fields as { path: string }[] | undefined)?.[0]?.path.split('.') ?? [];
    const name = index && this.calls.refused?.(value, list, Number(index));
    return name ? `“${name}”: ` : '';
  }
}

/**
 * The list with one entry changed. The entry is found by its id: when somebody types fast, the page still holds the
 * entry as it was a letter ago.
 */
export function changed<E extends { id: string }>(
  entries: readonly E[],
  id: string,
  patch: Partial<E>,
): E[] {
  return entries.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry));
}

/** The list with one entry a place further up or down, past the next one of those that count as its neighbours. */
export function moved<E>(
  entries: readonly E[],
  isIt: (entry: E) => boolean,
  by: 1 | -1,
  isNeighbour: (entry: E) => boolean = () => true,
): E[] {
  const near = entries.filter(isNeighbour);
  const from = near.findIndex(isIt);
  const [entry, other] = [near[from], near[from + by]];
  if (from < 0 || other === undefined) return [...entries];
  return entries.map((e) => (e === entry ? other : e === other ? entry : e));
}

/** Why a text cannot be saved; empty when it can. */
export function textProblem(of: string, what: string, text: string, limit: number): string {
  const length = text.trim().length;
  if (length === 0) return `“${of}”: ${what} is empty.`;
  return length > limit ? `“${of}”: ${what} has ${length} letters, ${limit} is the most.` : '';
}

/** For a field that is drawn by the change that was just made. */
export function focusSoon(fieldId: string): void {
  setTimeout(() => document.getElementById(fieldId)?.focus());
}
