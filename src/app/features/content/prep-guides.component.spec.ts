import { afterEach, describe, expect, it, vi } from 'vitest';
import { openContentPage } from '../../../testing/content-page';
import { ApiClientError } from '../../core/api/api-client.service';
import type { PrepGuide, PrepGuides } from './content.service';
import { PrepGuidesComponent } from './prep-guides.component';

const guide = (id: string, active = true): PrepGuide => ({
  id,
  title: `Guide ${id}`,
  summary: `About ${id}`,
  items: [`Tip 1 of ${id}`, `Tip 2 of ${id}`],
  active,
});
const [A, B] = [guide('a'), guide('b', false)];
const TIPS = 'Tips, each on its own line';

describe('PrepGuidesComponent', () => {
  const open = async () => {
    const service = {
      getPrepGuides: vi.fn().mockResolvedValue({ version: 'v1', guides: [A, B] }),
      savePrepGuides: vi.fn(async (guides: PrepGuides) => ({ ...guides, version: 'v2' })),
    };
    const page = await openContentPage(PrepGuidesComponent, service, ['support']);
    return { service, ...page };
  };

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('takes one tip per line, and leaves empty lines out on Save only', async () => {
    const { el, service, press, type, field, hasUnsaved } = await open();
    await press('Edit: Guide a');
    expect(field(TIPS).value).toBe('Tip 1 of a\nTip 2 of a');
    await type(TIPS, 'Drink water.\n\n  Bring your ID. \n');
    expect(field(TIPS).value).toBe('Drink water.\n\n  Bring your ID. \n');
    expect(el.textContent).toContain('2 of 12');
    await press('Save');
    expect(service.savePrepGuides).toHaveBeenCalledExactlyOnceWith({
      version: 'v1',
      guides: [{ ...A, items: ['Drink water.', 'Bring your ID.'] }, B],
    });
    expect(field(TIPS).value).toBe('Drink water.\nBring your ID.');
    expect(hasUnsaved()).toBe(false);
  });

  it('adds, moves, shows and removes a guide', async () => {
    const { service, press, type, rows, field } = await open();
    await press('Add a guide');
    expect(document.activeElement).toBe(field('Title'));
    await type('Title', 'Fasting');
    await type('Short text below the title', 'Before a sugar test');
    await type(TIPS, 'Eat nothing for 10 hours.');
    await press('Move up: Fasting');
    await press('Show: Guide b');
    await press('Remove: Guide a');
    expect(rows('Preparation guides')).toEqual(['Fasting', 'Guide b']);
    await press('Save');
    expect(service.savePrepGuides.mock.calls[0][0].guides).toEqual([
      {
        id: expect.stringMatching(/^[a-z0-9-]{1,64}$/),
        title: 'Fasting',
        summary: 'Before a sugar test',
        items: ['Eat nothing for 10 hours.'],
        active: true,
      },
      { ...B, active: true },
    ]);
  });

  it.each([
    ['Title', '', '“New guide”: the title is empty.'],
    ['Title', 't'.repeat(61), 'the title has 61 letters, 60 is the most.'],
    ['Short text below the title', ' ', '“Guide a”: the short text is empty.'],
    ['Short text below the title', 's'.repeat(121), 'the short text has 121 letters'],
    [TIPS, '\n \n', '“Guide a”: write 1 to 12 tips. There are 0 now.'],
    [TIPS, 'x\n'.repeat(13), '“Guide a”: write 1 to 12 tips. There are 13 now.'],
    [TIPS, `fine\n${'x'.repeat(301)}`, '“Guide a”: one tip has 301 letters, 300 is the most.'],
  ])('does not send a wrong text: %s', async (label, value, problem) => {
    const { service, press, type, message } = await open();
    await press('Edit: Guide a');
    await type(label, value);
    await press('Save');
    expect(message()).toContain(problem);
    expect(service.savePrepGuides).not.toHaveBeenCalled();
  });

  it('opens the guide that the server refuses, and says which one it is', async () => {
    const { service, press, message, field } = await open();
    service.savePrepGuides.mockRejectedValue(
      new ApiClientError(422, 'claims_wording', 'Leave out words that promise.', {
        fields: [{ path: 'guides.1.items.0' }],
      }),
    );
    await press('Hide: Guide a');
    await press('Save');
    expect(message()).toBe('“Guide b”: Leave out words that promise.');
    expect(field('Title').value).toBe('Guide b');
  });
});
