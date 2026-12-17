import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { LabDetailComponent } from './lab-detail.component';
import { labMapLink, mapPointFromLinkField } from '../services/lab-map-link';
import { LabsService, type LabRecord } from '../services/labs.service';
import { MembersService } from '../../members/members.service';

describe('LabDetailComponent', () => {
  let fixture: ComponentFixture<LabDetailComponent>;
  let component: LabDetailComponent;
  let mockLabsService: {
    getLab: ReturnType<typeof vi.fn>;
    updateLab: ReturnType<typeof vi.fn>;
    deactivateLab: ReturnType<typeof vi.fn>;
    reactivateLab: ReturnType<typeof vi.fn>;
    previewReportHeader: ReturnType<typeof vi.fn>;
    resolveMapLink: ReturnType<typeof vi.fn>;
  };
  let mockMembersService: {
    listMembers: ReturnType<typeof vi.fn>;
  };

  const partnerLab: LabRecord = {
    id: '22222222-2222-4222-8222-222222222222',
    code: 'metro_diag',
    name: 'Metro Diagnostics',
    kind: 'partner',
    city: 'Bengaluru',
    address: '100 Residency Road',
    contact_name: 'Ramesh',
    contact_phone: '+919900001111',
    contact_email: 'lab@metro.example',
    report_display_name: 'Metro Partner Reference Lab',
    report_address_line: '100 Residency Road, Bengaluru',
    report_accreditation_text: 'NABL MC-1234',
    report_trim_top_mm: 12,
    report_trim_bottom_mm: 8,
    active: true,
    staff_count: 1,
    created_at: '2026-12-14T00:00:00.000Z',
    updated_at: '2026-12-14T00:00:00.000Z',
  };

  beforeEach(async () => {
    mockLabsService = {
      getLab: vi.fn().mockResolvedValue({ kind: 'lab', lab: partnerLab }),
      updateLab: vi.fn().mockImplementation(async (_id: string, body: Partial<LabRecord>) => ({
        kind: 'lab',
        lab: { ...partnerLab, ...body },
      })),
      deactivateLab: vi.fn(),
      reactivateLab: vi.fn(),
      resolveMapLink: vi.fn(),
      previewReportHeader: vi.fn().mockResolvedValue({
        blob: new Blob(['%PDF-1.4\n%%EOF\n'], { type: 'application/pdf' }),
        minScalePct: 68,
        pageCount: 2,
      }),
    };
    mockMembersService = {
      listMembers: vi.fn().mockResolvedValue({ members: [] }),
    };

    await TestBed.configureTestingModule({
      imports: [LabDetailComponent],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: new Map([['labId', partnerLab.id]]) } },
        },
        { provide: LabsService, useValue: mockLabsService },
        { provide: MembersService, useValue: mockMembersService },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LabDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
  });

  it('loads and saves accreditation & trims while hiding Report Display Name and Report Address Line inputs', async () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(component.loading()).toBe(false);
    expect(el.querySelector('[data-testid="save-header-btn"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="edit-report-display-name"]')).toBeNull();
    expect(el.querySelector('[data-testid="edit-report-address"]')).toBeNull();
    expect(el.querySelector('[data-testid="edit-report-accreditation"]')).not.toBeNull();
    expect(component.editTrimTopMm()).toBe(12);
    expect(component.editTrimBottomMm()).toBe(8);

    component.editTrimTopMm.set(75);
    await component.saveHeaderSettings();
    expect(mockLabsService.updateLab).not.toHaveBeenCalled();
    expect(component.errorMessage()).toContain('0 and 60 mm');

    component.editTrimTopMm.set(18);
    component.editTrimBottomMm.set(10);
    component.editReportAccreditationText.set('NABL MC-9999');
    await component.saveHeaderSettings();
    expect(mockLabsService.updateLab).toHaveBeenCalledWith(partnerLab.id, {
      report_accreditation_text: 'NABL MC-9999',
      report_trim_top_mm: 18,
      report_trim_bottom_mm: 10,
    });
  });

  it('renders live non-stored preview PDF and displays scale warning below 75%', async () => {
    const file = new File(['%PDF-1.4\n%%EOF\n'], 'sample.pdf', { type: 'application/pdf' });
    component.samplePdfFile.set(file);
    component.editTrimTopMm.set(20);
    await component.previewHeaderWithSample();
    fixture.detectChanges();

    expect(mockLabsService.previewReportHeader).toHaveBeenCalledWith(partnerLab.id, file, {
      report_accreditation_text: 'NABL MC-1234',
      report_trim_top_mm: 20,
      report_trim_bottom_mm: 8,
    });
    expect(component.previewMinScalePct()).toBe(68);
    expect(component.previewPageCount()).toBe(2);
    const textBelow = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');
    expect(textBelow).toContain('Prints at 68% of original size');
    expect(textBelow).toContain("Trim more of the lab's own header or footer to make it larger.");

    mockLabsService.previewReportHeader.mockResolvedValueOnce({
      blob: new Blob(['%PDF-1.4\n%%EOF\n'], { type: 'application/pdf' }),
      minScalePct: 93,
      pageCount: 2,
    });
    await component.previewHeaderWithSample();
    fixture.detectChanges();
    const textGood = (fixture.nativeElement as HTMLElement).textContent?.replace(/\s+/g, ' ');
    expect(textGood).toContain('Prints at 93% of original size');
    expect(textGood).not.toContain(
      "Trim more of the lab's own header or footer to make it larger.",
    );
  });

  it('turns the link field into a map point, reusing the saved pin when unchanged', async () => {
    const resolve = vi.fn().mockResolvedValue({ latitude: 17.4483, longitude: 78.3915 });
    const saved = { latitude: 12.9, longitude: 77.5 };
    expect(await mapPointFromLinkField('  ', saved, resolve)).toBeNull();
    expect(await mapPointFromLinkField(labMapLink(saved), saved, resolve)).toEqual(saved);
    expect(resolve).not.toHaveBeenCalled();
    expect(await mapPointFromLinkField(' https://maps.app.goo.gl/AbC ', saved, resolve)).toEqual({
      latitude: 17.4483,
      longitude: 78.3915,
    });
    expect(resolve).toHaveBeenCalledWith('https://maps.app.goo.gl/AbC');
  });

  it('saves the lab pincode and map location with the profile, and checks them first', async () => {
    component.editPincode.set('012345');
    await component.saveProfile();
    expect(mockLabsService.updateLab).not.toHaveBeenCalled();
    expect(component.errorMessage()).toContain('Pincode must be 6 digits');

    component.editPincode.set('500064');
    mockLabsService.resolveMapLink.mockRejectedValueOnce(new Error('no pin'));
    component.editLocation.set('https://www.google.com/maps/place/Somewhere');
    await component.saveProfile();
    expect(mockLabsService.updateLab).not.toHaveBeenCalled();
    expect(component.errorMessage()).toBe('Could not update lab');

    mockLabsService.resolveMapLink.mockResolvedValueOnce({ latitude: 17.4483, longitude: 78.3915 });
    component.editLocation.set('https://maps.app.goo.gl/AbCdEf');
    await component.saveProfile();
    expect(mockLabsService.resolveMapLink).toHaveBeenLastCalledWith(
      'https://maps.app.goo.gl/AbCdEf',
    );
    expect(mockLabsService.updateLab).toHaveBeenCalledWith(
      partnerLab.id,
      expect.objectContaining({
        pincode: '500064',
        location: { latitude: 17.4483, longitude: 78.3915 },
      }),
    );
  });
});
