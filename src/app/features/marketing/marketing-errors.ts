import { ApiClientError } from '../../core/api/api-client.service';

/**
 * The text to show for a failed marketing request. The API's own contract message is safe to show
 * (it never holds personal values); anything else gets the screen's fallback. 503 is named, because
 * "try again shortly" is the only useful advice there.
 */
export function marketingErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiClientError) {
    if (error.status === 503 && error.details?.['push'] === 'down') {
      return 'Push is not connected yet: test send and scheduling are unavailable.';
    }
    if (error.status === 503) return 'Marketing is temporarily unavailable. Try again shortly.';
    if (error.message) return error.message;
  }
  return fallback;
}

/** The fields the server refused, by its own names (`valid_until`); empty for every other failure. */
export function refusedFields(error: unknown): string[] {
  const fields = error instanceof ApiClientError ? error.details?.['fields'] : null;
  if (!Array.isArray(fields)) return [];
  return fields.map((field: { path?: string }) => (field.path ?? '').split('.')[0]);
}
