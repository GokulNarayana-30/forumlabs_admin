import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LabsListComponent } from './labs-list.component';
import { LabsService } from '../services/labs.service';

describe('LabsListComponent Add lab form', () => {
  let fixture: ComponentFixture<LabsListComponent>;
  let component: LabsListComponent;
  let mockLabsService: {
    listLabs: ReturnType<typeof vi.fn>;
    createLab: ReturnType<typeof vi.fn>;
    resolveMapLink: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockLabsService = {
      listLabs: vi.fn().mockResolvedValue({ labs: [] }),
      createLab: vi.fn().mockResolvedValue({ kind: 'lab', lab: { name: 'Metro Diagnostics' } }),
      resolveMapLink: vi.fn().mockResolvedValue({ latitude: 17.4483, longitude: 78.3915 }),
    };
    await TestBed.configureTestingModule({
      imports: [LabsListComponent],
      providers: [provideRouter([]), { provide: LabsService, useValue: mockLabsService }],
    }).compileComponents();
    fixture = TestBed.createComponent(LabsListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  function fillRequired(): void {
    component.openCreateModal();
    component.formName.set('Metro Diagnostics');
    component.formCode.set('metro_diag');
    component.formCity.set('Hyderabad');
  }

  it('shows the pincode and map location inputs in the Add lab form', async () => {
    component.openCreateModal();
    fixture.detectChanges();
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="create-lab-pincode"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="create-lab-location"]')).not.toBeNull();
  });

  it('reads the Google Maps link and sends its pin with the new lab', async () => {
    fillRequired();
    component.formPincode.set(' 500064 ');
    component.formLocation.set('https://maps.app.goo.gl/AbCdEf');
    await component.submitCreate();
    expect(mockLabsService.resolveMapLink).toHaveBeenCalledWith('https://maps.app.goo.gl/AbCdEf');
    expect(mockLabsService.createLab).toHaveBeenCalledTimes(1);
    const body = mockLabsService.createLab.mock.calls[0][0];
    expect(body.pincode).toBe('500064');
    expect(body.location).toEqual({ latitude: 17.4483, longitude: 78.3915 });
  });

  it('leaves pincode and location out when they are empty', async () => {
    fillRequired();
    await component.submitCreate();
    expect(mockLabsService.resolveMapLink).not.toHaveBeenCalled();
    const body = mockLabsService.createLab.mock.calls[0][0];
    expect('pincode' in body).toBe(false);
    expect('location' in body).toBe(false);
  });

  it('refuses a pincode starting with 0 without calling the server', async () => {
    fillRequired();
    component.formPincode.set('056004');
    await component.submitCreate();
    expect(mockLabsService.createLab).not.toHaveBeenCalled();
    expect(component.modalError()).toBe('Pincode must be 6 digits and cannot start with 0.');
  });

  it('does not create the lab when the link cannot be read', async () => {
    fillRequired();
    mockLabsService.resolveMapLink.mockRejectedValueOnce(new Error('no pin'));
    component.formLocation.set('https://www.google.com/maps/place/Somewhere');
    await component.submitCreate();
    expect(mockLabsService.createLab).not.toHaveBeenCalled();
    expect(component.modalError()).toBe('Could not create partner lab');
  });

  it('clears the pincode and location when the form is opened again', () => {
    fillRequired();
    component.formPincode.set('500064');
    component.formLocation.set('17.4483, 78.3915');
    component.openCreateModal();
    expect(component.formPincode()).toBe('');
    expect(component.formLocation()).toBe('');
  });
});
