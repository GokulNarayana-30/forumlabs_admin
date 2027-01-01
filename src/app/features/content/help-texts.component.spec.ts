import { afterEach, describe, expect, it, vi } from 'vitest';
import { openContentPage } from '../../../testing/content-page';
import { ApiClientError } from '../../core/api/api-client.service';
import type { Faq, Faqs } from './content.service';
import { HelpTextsComponent } from './help-texts.component';

const faq = (id: string, topic: Faq['topic'], active = true): Faq => ({
  id,
  topic,
  question: `Question ${id}?`,
  answer: `Answer ${id}.`,
  active,
});
/** As on the server: one list, in which the topics are mixed. */
const [A, B, C, D] = [
  faq('a', 'booking'),
  faq('b', 'payment'),
  faq('c', 'booking', false),
  faq('d', 'booking'),
];

describe('HelpTextsComponent', () => {
  const open = async () => {
    const service = {
      getFaqs: vi.fn().mockResolvedValue({ version: 'v1', faqs: [A, B, C, D] }),
      saveFaqs: vi.fn(async (faqs: Faqs) => ({ ...faqs, version: 'v2' })),
    };
    const page = await openContentPage(HelpTextsComponent, service, ['support']);
    /** What the server gets. */
    const saved = async () => {
      await page.press('Save');
      return service.saveFaqs.mock.calls.at(-1)?.[0].faqs;
    };
    return { service, saved, ...page };
  };

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('has the headings of the app in its order, with the hidden questions marked', async () => {
    const { el, rows, part } = await open();
    expect([...el.querySelectorAll('h2')].map((h) => h.textContent?.trim())).toEqual([
      'Booking',
      'Payment',
      'Collection',
      'Reports',
    ]);
    expect(rows('Booking')).toEqual(['Question a?', 'Question c? | Hidden', 'Question d?']);
    expect(part('Reports').textContent).toContain('the app leaves this heading out');
    expect([...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim())).toEqual([
      'Help questions',
      'Preparation guides',
    ]);
  });

  it('a question and its answer are changed in place, one form at a time', async () => {
    const { el, service, saved, press, type, field, rows, message } = await open();
    await press('Edit: Question a?');
    await press('Edit: Question b?');
    expect(el.querySelectorAll('[data-testid="entry-form"]')).toHaveLength(1);
    const box = field('Question');
    await type('Question', 'Can I pay online?');
    await type('Answer', 'Yes.\nBy UPI or card.');
    // The same box: otherwise the cursor would jump out of it with every letter.
    expect(field('Question')).toBe(box);
    expect(rows('Payment')).toEqual(['Can I pay online?']);
    const changed = { ...B, question: 'Can I pay online?', answer: 'Yes.\nBy UPI or card.' };
    expect(await saved()).toEqual([A, changed, C, D]);
    expect(service.saveFaqs.mock.calls[0][0].version).toBe('v1');
    expect(message()).toContain('Saved.');
  });

  it('a new question goes to the end of its heading, and the cursor into its first box', async () => {
    const { saved, press, type, field, rows } = await open();
    await press('Add a question under Payment');
    expect(document.activeElement).toBe(field('Question'));
    await type('Question', 'Is cash fine?');
    await type('Answer', 'Yes, at the visit.');
    expect(rows('Payment')).toEqual(['Question b?', 'Is cash fine?']);
    const faqs = (await saved())!;
    expect(faqs.slice(0, 4)).toEqual([A, B, C, D]);
    expect(faqs[4]).toEqual({
      id: expect.stringMatching(/^[a-z0-9-]{1,64}$/),
      topic: 'payment',
      question: 'Is cash fine?',
      answer: 'Yes, at the visit.',
      active: true,
    });
  });

  it('a question moves past the next one of its heading, and the other headings stay', async () => {
    const { saved, press, rows, button } = await open();
    expect(button('Move up: Question a?')?.disabled).toBe(true);
    expect(button('Move down: Question d?')?.disabled).toBe(true);
    await press('Move down: Question a?');
    expect(rows('Booking')).toEqual(['Question c? | Hidden', 'Question a?', 'Question d?']);
    expect(await saved()).toEqual([C, B, A, D]);
  });

  it('a double click moves a question two places', async () => {
    const { rows, doublePress } = await open();
    await doublePress('Move down: Question a?');
    expect(rows('Booking')).toEqual(['Question c? | Hidden', 'Question d?', 'Question a?']);
  });

  it('a double click removes one question, though its second click lands on the next one', async () => {
    const { rows, press, button, settle } = await open();
    await press('Remove: Question a?');
    button('Remove: Question c?')!.dispatchEvent(
      new MouseEvent('click', { detail: 2, bubbles: true }),
    );
    await settle();
    expect(rows('Booking')).toEqual(['Question c? | Hidden', 'Question d?']);
  });

  it('hides, shows and removes', async () => {
    const { saved, press, rows } = await open();
    await press('Hide: Question a?');
    await press('Show: Question c?');
    await press('Remove: Question d?');
    expect(rows('Booking')).toEqual(['Question a? | Hidden', 'Question c?']);
    expect(await saved()).toEqual([{ ...A, active: false }, B, { ...C, active: true }]);
  });

  it('a question goes under another heading', async () => {
    const { saved, press, choose, rows, field } = await open();
    await press('Edit: Question d?');
    await choose('Under the heading', 'reports');
    expect(rows('Reports')).toEqual(['Question d?']);
    expect(document.activeElement).toBe(field('Under the heading'));
    expect((await saved())![3]).toEqual({ ...D, topic: 'reports' });
  });

  it.each([
    ['Question', '  ', '“New question”: the question is empty.'],
    ['Question', 'q'.repeat(151), 'the question has 151 letters, 150 is the most.'],
    ['Answer', '', '“Question b?”: the answer is empty.'],
    ['Answer', 'a'.repeat(1001), '“Question b?”: the answer has 1001 letters, 1000 is the most.'],
  ])('does not send a wrong %s, and opens it', async (label, value, problem) => {
    const { service, press, type, message, button } = await open();
    await press('Edit: Question b?');
    await type(label, value);
    await press(`Close: ${label === 'Question' ? value.trim() || 'New question' : 'Question b?'}`);
    await press('Save');
    expect(message()).toContain(problem);
    expect(service.saveFaqs).not.toHaveBeenCalled();
    expect(button('Edit: Question a?')).toBeDefined();
    expect(document.querySelectorAll('[data-testid="entry-form"]')).toHaveLength(1);
  });

  it('opens the question that the server refuses, and says which one it is', async () => {
    const { service, press, message, field } = await open();
    service.saveFaqs.mockRejectedValue(
      new ApiClientError(422, 'claims_wording', 'Leave out words that promise.', {
        fields: [{ path: 'faqs.3.answer' }],
      }),
    );
    await press('Hide: Question a?');
    await press('Save');
    expect(message()).toBe('“Question d?”: Leave out words that promise.');
    expect(field('Answer').value).toBe('Answer d.');
  });
});
