import { TestBed } from '@angular/core/testing';
import { LabLinkProblem } from '../../services/reports.service';
import { LabLinkProblemsComponent } from './lab-link-problems.component';

const problem = (over: Partial<LabLinkProblem> = {}): LabLinkProblem => ({
  order_id: 'ord-1',
  booking_ref: 'FL-2026-100001',
  patient_code: 'FL-P-100001',
  failure: 'unknown_tests',
  unknown_tests: ['VITD', 'XYZ'],
  failures: 2,
  last_tried_at: '2026-12-12T10:00:00.000Z',
  ...over,
});

function render(problems: LabLinkProblem[]): HTMLElement {
  const fixture = TestBed.createComponent(LabLinkProblemsComponent);
  fixture.componentRef.setInput('problems', problems);
  fixture.detectChanges();
  return fixture.nativeElement;
}

describe('LabLinkProblemsComponent', () => {
  it('shows nothing when there are no problems', () => {
    expect(render([]).textContent?.trim()).toBe('');
  });

  it('names the booking, the person, the reason and the unknown tests', () => {
    const text = render([problem()]).textContent;
    expect(text).toContain('FL-2026-100001');
    expect(text).toContain('FL-P-100001');
    expect(text).toContain('OpenLIMS has no test with these codes');
    expect(text).toContain('VITD, XYZ');
  });

  it('lists two people on the same booking', () => {
    const el = render([problem(), problem({ patient_code: 'FL-P-100002' })]);
    expect(el.querySelectorAll('li')).toHaveLength(2);
  });

  it.each([
    ['unreachable', 'tried again automatically'],
    ['key_refused', 'link key'],
    ['link_off', 'switched off'],
    ['lab_details_missing', 'name, address or phone'],
    ['booking_refused', 'did not accept'],
    ['report_refused', 'could not be added'],
    ['something_new', 'could not read'],
  ])('explains %s', (failure, words) => {
    expect(render([problem({ failure, unknown_tests: [] })]).textContent).toContain(words);
  });
});
