import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LabLinkProblem } from '../../services/reports.service';

/** What happened and what to do about it, for each reason the API gives. */
const FAILURE_TEXT: Record<string, string> = {
  unreachable: 'OpenLIMS did not answer. This is tried again automatically.',
  key_refused: 'OpenLIMS refused the link key. Ask the administrator to check it on both sides.',
  link_off: 'The link is switched off in OpenLIMS. Ask the administrator to set its link key.',
  lab_details_missing:
    'The lab name, address or phone is not set in OpenLIMS. Ask the administrator to set them.',
  unknown_tests:
    'OpenLIMS has no test with these codes. Add them there, or register this patient by hand and upload the report here.',
  booking_refused:
    'OpenLIMS did not accept these booking details. Register this patient by hand and upload the report here.',
  unexpected_answer: 'OpenLIMS gave an answer we could not read. Ask the administrator.',
  report_refused:
    'The signed report could not be added here. Download it from OpenLIMS and upload it.',
};

/** Bookings the lab system did not take, or whose report did not come back. Nothing when there are none. */
@Component({
  selector: 'app-lab-link-problems',
  standalone: true,
  imports: [DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './lab-link-problems.component.html',
})
export class LabLinkProblemsComponent {
  readonly problems = input.required<LabLinkProblem[]>();

  reason(problem: LabLinkProblem): string {
    return FAILURE_TEXT[problem.failure] ?? FAILURE_TEXT['unexpected_answer'];
  }
}
