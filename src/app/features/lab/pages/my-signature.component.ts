import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiClient, ApiClientError } from '../../../core/api/api-client.service';
import { errorText } from '../../../core/api/error-text';
import { StaffStateService } from '../../../core/state/staff-state.service';
import { UiButtonComponent } from '../../../shared/ui';
import { cropInk, previewInk, readSignaturePhoto } from '../domain/signature-ink';

interface Profile {
  user_id: string;
  display_name: string;
  signature_title: string | null;
  registration_no: string | null;
  revision: number;
  ink: string | null;
}

const endpoint = '/staff/me/signature';

@Component({
  selector: 'app-my-signature',
  standalone: true,
  imports: [RouterLink, UiButtonComponent],
  templateUrl: './my-signature.component.html',
})
export class MySignatureComponent implements OnInit {
  private readonly api = inject(ApiClient);
  private readonly destroy = inject(DestroyRef);
  readonly staff = inject(StaffStateService);
  private readonly owner = this.staff.currentUserId();
  readonly current = computed(
    () =>
      this.owner &&
      this.owner === this.staff.currentUserId() &&
      this.staff.hasExplicitRole('pathologist'),
  );
  readonly profile = signal<Profile | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly reading = signal(false);
  readonly busy = computed(() => this.loading() || this.saving() || this.reading());
  readonly mode = signal<'upload' | 'draw'>('upload');
  readonly pending = signal<string | null>(null);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly stale = signal(false);
  readonly threshold = signal(160);
  readonly photo = signal<HTMLCanvasElement | null>(null);
  readonly drawing = signal(false);
  private readonly pad = viewChild<ElementRef<HTMLCanvasElement>>('pad');
  private readonly preview = viewChild<ElementRef<HTMLCanvasElement>>('preview');
  private pointer: number | null = null;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.current() || this.busy()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      const profile = await firstValueFrom(this.api.get<Profile>(endpoint));
      if (!this.current() || this.destroy.destroyed || profile.user_id !== this.owner) return;
      this.profile.set(profile);
      this.stale.set(false);
      this.reset();
    } catch (err) {
      this.error.set(errorText(err, 'Could not load your signature. Try again.'));
    } finally {
      this.loading.set(false);
    }
  }

  private show(ink: string | null): void {
    const canvas = this.preview()?.nativeElement;
    if (canvas) previewInk(canvas, ink);
  }

  reset(): void {
    this.pointer = null;
    this.drawing.set(false);
    this.pending.set(null);
    this.photo.set(null);
    this.saved.set(false);
    this.error.set('');
    this.threshold.set(160);
    const pad = this.pad()?.nativeElement;
    pad?.getContext('2d')?.clearRect(0, 0, pad.width, pad.height);
    this.show(this.profile()?.ink ?? null);
  }

  switchMode(mode: 'draw' | 'upload'): void {
    if (mode === this.mode() || this.busy()) return;
    this.reset();
    this.mode.set(mode);
  }

  async selectFile(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    if (!file || this.busy()) return;
    input.value = '';
    this.reset();
    this.reading.set(true);
    try {
      const source = await readSignaturePhoto(file);
      if (this.destroy.destroyed || !this.current()) return;
      this.photo.set(source);
      this.adjust(this.threshold());
    } catch {
      this.error.set('Choose a clear PNG or JPG up to 8 MB.');
    } finally {
      this.reading.set(false);
    }
  }

  adjust(value: number): void {
    this.threshold.set(value);
    const source = this.photo();
    if (source) this.updatePreview(source, value);
  }

  private updatePreview(source: HTMLCanvasElement, threshold = 160): void {
    const ink = cropInk(source, threshold);
    this.pending.set(ink);
    this.show(ink ?? this.profile()?.ink ?? null);
    this.error.set(
      ink
        ? ''
        : this.mode() === 'draw'
          ? 'Draw a larger signature before saving.'
          : 'No clear signature found. Adjust the ink or use a closer crop on plain white paper.',
    );
  }

  private point(event: PointerEvent, canvas: HTMLCanvasElement) {
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * canvas.width) / box.width,
      y: ((event.clientY - box.top) * canvas.height) / box.height,
    };
  }

  start(event: PointerEvent): void {
    if (event.button !== 0 || this.busy() || this.drawing() || this.mode() !== 'draw') return;
    const pad = this.pad()!.nativeElement;
    const ctx = pad.getContext('2d');
    if (!ctx) return;
    pad.setPointerCapture(event.pointerId);
    this.pointer = event.pointerId;
    this.saved.set(false);
    this.drawing.set(true);
    this.error.set('');
    const pos = this.point(event, pad);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  }

  move(event: PointerEvent): void {
    if (event.pointerId !== this.pointer) return;
    const pad = this.pad()!.nativeElement;
    const ctx = pad.getContext('2d')!;
    const pos = this.point(event, pad);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
  }

  finish(event: PointerEvent): void {
    if (event.pointerId !== this.pointer) return;
    if (event.type === 'pointerup') this.move(event);
    this.pointer = null;
    this.drawing.set(false);
    this.updatePreview(this.pad()!.nativeElement);
  }

  async save(): Promise<void> {
    const profile = this.profile();
    const ink = this.pending();
    if (!this.current() || !profile || !ink || this.busy() || this.stale() || this.drawing())
      return;
    this.saving.set(true);
    this.error.set('');
    try {
      const { revision } = await firstValueFrom(
        this.api.post<{ revision: number }>(
          endpoint,
          {
            expected_user_id: profile.user_id,
            expected_revision: profile.revision,
            ink,
          },
          { idempotent: true },
        ),
      );
      if (this.destroy.destroyed || !this.current()) return;
      this.profile.set({ ...profile, revision, ink });
      this.reset();
      this.saved.set(true);
    } catch (err) {
      this.stale.set(err instanceof ApiClientError && err.code === 'signature_changed');
      this.error.set(errorText(err, 'Could not save your signature. Try again.'));
    } finally {
      this.saving.set(false);
    }
  }
}
