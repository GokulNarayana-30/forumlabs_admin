import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { errorText } from '../../core/api/error-text';
import { StaffStateService } from '../../core/state/staff-state.service';
import { CreateMemberModalComponent } from '../members/create-member-modal.component';
import type { StaffMember } from '../members/members.service';
import { isPersonLike } from './people-search';
import { PeopleSearchComponent } from './people-search.component';
import { PersonNameComponent } from './person-name.component';
import { PhlebotomistTabsComponent } from './phlebotomist-tabs.component';
import { ListedPhlebotomist, PhlebotomistsService } from './phlebotomists.service';
import { PresenceComponent } from './presence.component';

type Group = 'active' | 'on_duty' | 'not_here' | 'not_active';

/** Everyone with the phlebotomist role. A super admin adds people here; a name opens the page of that person. */
@Component({
  selector: 'app-phlebotomist-list',
  standalone: true,
  imports: [
    CreateMemberModalComponent,
    PeopleSearchComponent,
    PersonNameComponent,
    PhlebotomistTabsComponent,
    PresenceComponent,
  ],
  templateUrl: './phlebotomist-list.component.html',
})
export class PhlebotomistListComponent implements OnInit {
  private readonly service = inject(PhlebotomistsService);
  private readonly staff = inject(StaffStateService);

  readonly people = signal<ListedPhlebotomist[] | null>(null);
  readonly isLoading = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');
  readonly isAdding = signal(false);
  readonly search = signal('');
  readonly group = signal<Group>('active');

  readonly canAdd = computed(() => this.staff.hasRole('super_admin'));
  /** Only whoever is like the search, so the numbers say in which group somebody is. */
  readonly groups = computed(() => {
    const found = (this.people() ?? []).filter((p) => isPersonLike(p.member, this.search()));
    const active = found.filter((p) => p.member.status === 'active');
    const groups: { id: Group; label: string; people: ListedPhlebotomist[] }[] = [
      { id: 'active', label: 'Active', people: active },
      { id: 'on_duty', label: 'On duty now', people: active.filter((p) => p.duty) },
      {
        id: 'not_here',
        label: 'Not here',
        people: active.filter((p) => p.presence?.state === 'not_here'),
      },
      {
        id: 'not_active',
        label: 'Not active',
        people: found.filter((p) => p.member.status === 'disabled'),
      },
    ];
    return groups;
  });
  readonly shown = computed(() => this.groups().find(({ id }) => id === this.group())!.people);

  private generation = 0;

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    const generation = ++this.generation;
    this.isLoading.set(true);
    this.errorMessage.set('');
    try {
      const { people } = await this.service.getPeople();
      if (generation === this.generation) this.people.set(people);
    } catch (err: unknown) {
      if (generation === this.generation)
        this.errorMessage.set(errorText(err, 'Could not load the phlebotomists'));
    } finally {
      if (generation === this.generation) this.isLoading.set(false);
    }
  }

  onAdded(member: StaffMember): void {
    // The server leaves the number out when it belongs to another account, and says so only this way.
    const phone = member.phone
      ? ''
      : ' The phone number was not saved: it belongs to another account too. Add it on their page.';
    this.successMessage.set(
      `${member.display_name} was added, and signs in to the phlebotomist app with ${member.email} and the password that you chose.${phone}`,
    );
    void this.load();
  }
}
