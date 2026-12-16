import type { CanDeactivateFn } from '@angular/router';

export interface HasUnsavedChanges {
  canDeactivate(): boolean;
}

export const unsavedRangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) =>
  component.canDeactivate();
