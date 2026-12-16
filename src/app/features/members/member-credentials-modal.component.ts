import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  inject,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MembersService, StaffMember } from './members.service';
import { errorText } from '../../core/api/error-text';

@Component({
  selector: 'app-member-credentials-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './member-credentials-modal.component.html',
})
export class MemberCredentialsModalComponent implements OnChanges, OnDestroy {
  private generation = 0;
  private readonly membersService = inject(MembersService);

  @Input() visible = false;
  @Input() member: StaffMember | null = null;

  @Output() visibleChange = new EventEmitter<boolean>();
  @Output() memberUpdated = new EventEmitter<StaffMember>();

  readonly signatureTitle = signal<string>('');
  readonly registrationNo = signal<string>('');
  readonly isSubmitting = signal<boolean>(false);
  readonly errorMessage = signal<string>('');

  ngOnDestroy(): void {
    this.generation++;
  }

  ngOnChanges(): void {
    this.generation++;
    this.signatureTitle.set(this.member?.signature_title ?? '');
    this.registrationNo.set(this.member?.registration_no ?? '');
    this.errorMessage.set('');
    this.isSubmitting.set(false);
  }

  close(): void {
    this.generation++;
    this.visible = false;
    this.visibleChange.emit(false);
    this.errorMessage.set('');
    this.isSubmitting.set(false);
  }

  async save(): Promise<void> {
    if (!this.member || this.isSubmitting()) return;
    const generation = this.generation;
    const cleanTitle = this.signatureTitle().trim();
    const cleanRegNo = this.registrationNo().trim();

    if (cleanTitle.length > 120) {
      this.errorMessage.set('Signature title must be 120 characters or fewer.');
      return;
    }
    if (cleanRegNo.length > 60) {
      this.errorMessage.set('Registration number must be 60 characters or fewer.');
      return;
    }
    if (cleanRegNo && !/^[A-Za-z0-9 ./-]+$/.test(cleanRegNo)) {
      this.errorMessage.set(
        'Registration number may contain only letters, numbers, spaces, dots, slashes, and hyphens.',
      );
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set('');

    try {
      const res = await this.membersService.updateCredentials(this.member.member_id, {
        signature_title: cleanTitle ? cleanTitle : null,
        registration_no: cleanRegNo ? cleanRegNo : null,
      });
      if (generation !== this.generation) return;
      if (res.kind === 'staff_change_not_allowed') {
        this.errorMessage.set(`Credentials update not allowed: ${res.reason}`);
        return;
      }

      this.member = res.member;
      this.memberUpdated.emit(res.member);
      this.close();
    } catch (err: unknown) {
      if (generation !== this.generation) return;
      this.errorMessage.set(errorText(err, 'Failed to update signature credentials'));
    } finally {
      if (generation === this.generation) this.isSubmitting.set(false);
    }
  }
}
