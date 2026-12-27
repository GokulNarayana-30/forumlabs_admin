import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { errorText } from '../../core/api/error-text';
import { MembersService, StaffMember } from './members.service';
import { INDIAN_MOBILE, PhoneBoxComponent } from './phone-box.component';

/** Adds or changes the phone number of a phlebotomist, the one that customers call. */
@Component({
  selector: 'app-change-phone-modal',
  standalone: true,
  imports: [PhoneBoxComponent],
  templateUrl: './change-phone-modal.component.html',
})
export class ChangePhoneModalComponent {
  private readonly members = inject(MembersService);

  readonly visible = input(false);
  readonly member = input.required<StaffMember>();
  readonly closed = output<void>();
  readonly phoneChanged = output<void>();

  readonly phone = signal('');
  readonly isSaving = signal(false);
  readonly errorMessage = signal('');
  readonly canSave = computed(
    () =>
      !this.isSaving() && INDIAN_MOBILE.test(this.phone()) && this.phone() !== this.member().phone,
  );

  constructor() {
    // Each time it opens it starts with the saved number.
    effect(() => {
      if (!this.visible()) return;
      this.phone.set(this.member().phone ?? '');
      this.errorMessage.set('');
    });
  }

  async save(): Promise<void> {
    if (!this.canSave()) return;
    this.isSaving.set(true);
    this.errorMessage.set('');
    try {
      await this.members.changePhone(this.member().member_id, this.phone());
      this.phoneChanged.emit();
      this.closed.emit();
    } catch (err: unknown) {
      this.errorMessage.set(errorText(err, 'Could not save the phone number'));
    } finally {
      this.isSaving.set(false);
    }
  }
}
