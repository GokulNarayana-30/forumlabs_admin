import { Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-client.service';
import { UiButtonComponent } from '../../../shared/ui/ui-button.component';
import { marketingErrorMessage } from '../marketing-errors';
import { MarketingPicturesService } from './marketing-pictures.service';
import { PictureError } from './prepare-picture';

/** For a place without a size of its own, a pop-up: as wide as the largest phones. */
const DEFAULT_MAX_EDGE = 1200;

/** The server's own words for these are written for staff; its general ones are not about pictures. */
const OWN_CODES = ['picture_upload_not_ready', 'picture_too_large'];

function errorText(error: unknown): string {
  if (error instanceof PictureError) return error.message;
  if (error instanceof ApiClientError) {
    if (OWN_CODES.includes(error.code)) return error.message;
    if (error.code === 'validation_failed')
      return 'The server could not use this picture. Save it again as a JPG and try once more.';
  }
  return marketingErrorMessage(error, 'The picture could not be uploaded. Try again.');
}

/**
 * "Upload from computer", beside a field for a picture's link: prepares the chosen picture, stores it on the server and
 * gives out its link. The link is what gets saved, as if it had been pasted.
 */
@Component({
  selector: 'app-picture-upload',
  standalone: true,
  imports: [UiButtonComponent],
  host: { class: 'mt-2 block' },
  template: `
    @if (available()) {
      <input
        #file
        type="file"
        class="hidden"
        accept="image/jpeg,image/png,image/webp"
        [attr.data-testid]="name() + '-file'"
        [attr.aria-label]="label()"
        (change)="choose(file)"
      />
      <ui-button
        [label]="busy() ? 'Uploading…' : 'Upload from computer'"
        icon="pi pi-upload"
        size="small"
        [outlined]="true"
        [loading]="busy()"
        [ariaLabel]="label()"
        (onClick)="file.click()"
      />
      <p class="mt-1 text-xs text-surface-500">
        JPG, PNG or WebP. Anyone with the link can open the picture, so never use one that shows a
        patient or their data.
      </p>
      <div aria-live="polite">
        @if (done(); as text) {
          <p class="mt-1 text-xs text-green-700" [attr.data-testid]="name() + '-done'">
            {{ text }}
          </p>
        }
        @if (shapeNote(); as text) {
          <p class="mt-1 text-xs text-amber-700" [attr.data-testid]="name() + '-shape'">
            {{ text }}
          </p>
        }
      </div>
      @if (error(); as text) {
        <p role="alert" class="mt-1 text-xs text-red-600" [attr.data-testid]="name() + '-error'">
          {{ text }}
        </p>
      }
    }
  `,
})
export class PictureUploadComponent {
  private readonly pictures = inject(MarketingPicturesService);
  private readonly destroyRef = inject(DestroyRef);

  /** Which picture this is, for tests and for people who hear the screen ("Upload the website picture"). */
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  /** Off when the server says that uploading is not set up, or is too old to say anything. */
  readonly available = input(false);
  /** The size that fits this place best. A larger picture is made smaller: customers load it over mobile data. */
  readonly best = input<{ width: number; height: number } | null>(null);
  readonly uploaded = output<string>();

  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private readonly picture = signal<{ width: number; height: number; bytes: number } | null>(null);

  protected readonly done = computed(() => {
    const picture = this.picture();
    if (!picture) return null;
    const { width, height, bytes } = picture;
    return `Uploaded: ${width} × ${height} px, ${Math.max(1, Math.round(bytes / 1024))} KB. Save to use it.`;
  });

  /** Only a hint: the picture is stored and may be exactly what is wanted. */
  protected readonly shapeNote = computed(() => {
    const picture = this.picture();
    const best = this.best();
    if (!picture || !best) return null;
    const ratio = picture.width / picture.height / (best.width / best.height);
    return ratio > 1.25 || ratio < 0.8
      ? `This place is about ${best.width} × ${best.height} px, so the edges of this picture may be cut off.`
      : null;
  });

  async choose(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    // Without this, choosing the same file again after an error does nothing.
    input.value = '';
    if (!file || this.busy()) return;
    this.error.set(null);
    this.picture.set(null);
    this.busy.set(true);
    try {
      const best = this.best();
      const maxEdge = best ? Math.max(best.width, best.height) : DEFAULT_MAX_EDGE;
      const { blob, width, height } = await this.pictures.prepare(file, maxEdge);
      const url = await firstValueFrom(this.pictures.upload(blob));
      if (this.destroyRef.destroyed) return;
      this.picture.set({ width, height, bytes: blob.size });
      this.uploaded.emit(url);
    } catch (error) {
      this.error.set(errorText(error));
    } finally {
      this.busy.set(false);
    }
  }
}
