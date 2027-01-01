import { afterEach, describe, expect, it, vi } from 'vitest';
import { answer, openContentPage } from '../../../testing/content-page';
import { ApiClientError } from '../../core/api/api-client.service';
import type { HomeLists } from './content.service';
import { HomeListsComponent } from './home-lists.component';

const item = (name: string, active = true) => ({ id: `pkg-${name}`, name, active });
const choice = (name: string, kind: 'test' | 'package') => ({ id: `pkg-${name}`, name, kind });

const LISTS: HomeLists = {
  version: 'v1',
  popular: [item('Heart'), item('Old', false), item('Kidney')],
  top_tests: [item('CBC')],
  popular_searches: ['Thyroid', 'Full body'],
};
const CATALOG = [
  choice('Heart', 'package'),
  choice('Kidney', 'package'),
  choice('Women', 'package'),
  choice('CBC', 'test'),
  ...Array.from({ length: 12 }, (_, i) => choice(`Vitamin ${i}`, 'test')),
  choice('My Vitamin', 'test'),
];

describe('HomeListsComponent', () => {
  const open = async (lists = LISTS, roles?: string[]) => {
    const service = {
      getHomeLists: vi.fn().mockResolvedValue(lists),
      getCatalog: vi.fn().mockResolvedValue(CATALOG),
      countResults: vi.fn(async (words: string) => (words === 'Full body' ? 0 : 8)),
      saveHomeLists: vi.fn(async (value: HomeLists) => ({ ...value, version: 'v2' })),
    };
    return { service, ...(await openContentPage(HomeListsComponent, service, roles)) };
  };

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  it('says which packages the app leaves out: a hidden one, and those after the first six', async () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
    const popular = [item('Old', false), ...names.map((name) => item(name))];
    const { rows } = await open({ ...LISTS, popular });
    expect(rows('Popular health checkups')).toEqual([
      'Old | Hidden in the catalog',
      ...['A', 'B', 'C', 'D', 'E', 'F'],
      'G | After the first 6',
    ]);
  });

  it('adds, moves and removes, and sends the whole list on Save only', async () => {
    const { service, press, part, rows, message, hasUnsaved } = await open();
    const packages = part('Popular health checkups');
    expect(hasUnsaved()).toBe(false);
    await press('Add: Women', packages);
    await press('Move up: Women', packages);
    await press('Move up: Women', packages);
    await press('Remove: Old', packages);
    expect(rows('Popular health checkups')).toEqual(['Heart', 'Women', 'Kidney']);
    expect(service.saveHomeLists).not.toHaveBeenCalled();

    await press('Save');
    expect(service.saveHomeLists).toHaveBeenCalledExactlyOnceWith({
      ...LISTS,
      popular: [item('Heart'), item('Women'), item('Kidney')],
    });
    expect(message()).toBe('Saved. Customers see it the next time they open the app.');
    expect(hasUnsaved()).toBe(false);
  });

  it('a double click adds one, moves twice and removes one', async () => {
    const { doublePress, part, rows } = await open();
    const packages = part('Popular health checkups');
    await doublePress('Add: Women', packages);
    await doublePress('Move up: Women', packages);
    await doublePress('Remove: Heart', packages);
    await doublePress('Move down: Thyroid');
    expect(rows('Popular health checkups')).toEqual([
      'Women',
      'Old | Hidden in the catalog',
      'Kidney',
    ]);
    expect(rows('Popular searches')).toEqual(['Full body | Finds nothing', 'Thyroid | Finds 8']);
  });

  it('offers the few packages at once and the many tests by name, and nothing that is chosen', async () => {
    const { part, type } = await open();
    const offers = (heading: string) =>
      [...part(heading).querySelectorAll('button[aria-label^="Add: "]')].map((b) =>
        b.getAttribute('aria-label')!.slice(5),
      );
    expect(offers('Popular health checkups')).toEqual(['Women']);
    expect(offers('Top tests')).toEqual([]);
    await type('Add a test', 'vitamin');
    expect(offers('Top tests')).toEqual(Array.from({ length: 8 }, (_, i) => `Vitamin ${i}`));
    expect(part('Top tests').textContent).toContain('5 more. Type more of the name.');
    await type('Add a test', 'my vit');
    expect(offers('Top tests')).toEqual(['My Vitamin']);
    await type('Add a test', 'cbc');
    expect(offers('Top tests')).toEqual([]);
    expect(part('Top tests').textContent).toContain('No other test on sale has this name.');
  });

  it('says how much a customer finds with a search', async () => {
    const { rows, type, press, part } = await open();
    expect(rows('Popular searches')).toEqual(['Thyroid | Finds 8', 'Full body | Finds nothing']);
    await type('Add a search', '  HbA1c ');
    await press('Add', part('Popular searches'));
    expect(rows('Popular searches')).toContain('HbA1c | Finds 8');
  });

  it('a search that cannot be counted stays without a note', async () => {
    const service = {
      getHomeLists: vi.fn().mockResolvedValue(LISTS),
      getCatalog: vi.fn().mockResolvedValue(CATALOG),
      countResults: vi.fn().mockRejectedValue(new ApiClientError(429, 'rate_limited', 'Slow down')),
    };
    const { rows, message } = await openContentPage(HomeListsComponent, service);
    expect(rows('Popular searches')).toEqual(['Thyroid', 'Full body']);
    expect(message()).toBe('');
  });

  it.each([
    ['x', 'Write 2 to 40 letters.'],
    ['y'.repeat(41), 'Write 2 to 40 letters.'],
    ['thyroid', '“thyroid” is in the list already.'],
  ])('does not take the search %s', async (search, problem) => {
    const { type, press, part, rows } = await open();
    await type('Add a search', search);
    await press('Add', part('Popular searches'));
    expect(part('Popular searches').querySelector('[role="alert"]')?.textContent).toBe(problem);
    expect(rows('Popular searches')).toHaveLength(2);
  });

  it('does not save over a search that was typed and not added', async () => {
    const { service, type, press, message } = await open();
    await press('Remove: Full body');
    await type('Add a search', 'Sugar');
    await press('Save');
    expect(message()).toContain('“Sugar” is not in the list of searches yet.');
    expect(service.saveHomeLists).not.toHaveBeenCalled();
    await press('Add');
    await press('Save');
    expect(service.saveHomeLists).toHaveBeenCalledOnce();
  });

  it('a search that is in the list already does not hold up the Save', async () => {
    const { service, type, press, message } = await open();
    await press('Remove: Heart');
    await type('Add a search', 'THYROID');
    await press('Add');
    await press('Save');
    expect(message()).toContain('Saved.');
    expect(service.saveHomeLists.mock.calls[0][0].popular_searches).toEqual([
      'Thyroid',
      'Full body',
    ]);
  });

  it('takes no more than the server does', async () => {
    const many = Array.from({ length: 20 }, (_, i) => item(`P${i}`));
    const popular_searches = Array.from({ length: 10 }, (_, i) => `Word ${i}`);
    const { part } = await open({ ...LISTS, popular: many, popular_searches });
    expect(part('Popular health checkups').textContent).toContain('20 is the most.');
    expect(part('Popular searches').textContent).toContain('10 is the most.');
    expect(part('Popular health checkups').querySelector('input')).toBeNull();
    expect(part('Popular searches').querySelector('input')).toBeNull();
  });

  it('Undo brings everything back, after a question', async () => {
    const { press, rows, hasUnsaved } = await open();
    await press('Remove: Heart');
    const asked = answer(false);
    await press('Undo');
    expect(rows('Popular health checkups')).not.toContain('Heart');
    asked.mockReturnValue(true);
    await press('Undo');
    expect(rows('Popular health checkups')[0]).toBe('Heart');
    expect(hasUnsaved()).toBe(false);
  });

  it('asks before the page is left or closed, and only when something would be lost', async () => {
    const { page, press } = await open();
    const closes = () =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true })) !== false;
    const asked = answer(false);
    expect(page.canDeactivate()).toBe(true);
    expect(closes()).toBe(true);
    expect(asked).not.toHaveBeenCalled();
    await press('Remove: Heart');
    expect(page.canDeactivate()).toBe(false);
    expect(closes()).toBe(false);
    asked.mockReturnValue(true);
    expect(page.canDeactivate()).toBe(true);
  });

  it('nothing can be changed while a save is on its way, and it is sent once', async () => {
    const { service, el, press } = await open();
    const lists = () => el.querySelector('app-item-list')!.parentElement!;
    let arrive = (_: HomeLists) => {};
    service.saveHomeLists.mockReturnValue(new Promise<HomeLists>((resolve) => (arrive = resolve)));
    await press('Remove: Heart');
    await press('Save');
    expect(lists().inert).toBe(true);
    await press('Save');
    expect(service.saveHomeLists).toHaveBeenCalledOnce();
    arrive({ ...LISTS, version: 'v2' });
    await press('Remove: CBC');
    expect(lists().inert).toBe(false);
  });

  it('somebody else saved first: the changes stay to be read, and loading again shows the new lists', async () => {
    const { service, press, rows, message, button } = await open();
    const text = 'Somebody else changed this after you opened it. Load it again first.';
    service.saveHomeLists.mockRejectedValue(new ApiClientError(409, 'content_changed', text));
    await press('Remove: Heart');
    await press('Save');
    expect(message()).toContain(text);
    expect(rows('Popular health checkups')).not.toContain('Heart');

    service.getHomeLists.mockResolvedValue({ ...LISTS, version: 'v9', popular: [item('New')] });
    await press('Load again, without my changes');
    expect(rows('Popular health checkups')).toEqual(['New']);
    expect(button('Load again, without my changes')).toBeUndefined();
  });

  it('names the search that the server refuses, and keeps the changes', async () => {
    const { service, type, press, message, hasUnsaved } = await open();
    service.saveHomeLists.mockRejectedValue(
      new ApiClientError(422, 'claims_wording', 'Leave out words that promise.', {
        fields: [{ path: 'popular_searches.2' }],
      }),
    );
    await type('Add a search', 'Cure');
    await press('Add');
    await press('Save');
    expect(message()).toBe('“Cure”: Leave out words that promise.');
    expect(hasUnsaved()).toBe(true);
  });

  it('can be tried again when it does not load', async () => {
    const service = {
      getHomeLists: vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(LISTS),
      getCatalog: vi.fn().mockResolvedValue(CATALOG),
      countResults: vi.fn().mockResolvedValue(1),
    };
    const { message, press, rows } = await openContentPage(HomeListsComponent, service);
    expect(message()).toContain('Could not load this page');
    await press('Try again');
    expect(rows('Top tests')).toEqual(['CBC']);
    expect(message()).toBe('');
  });

  it.each([
    ['marketing', ['Home and search']],
    ['catalog_manager', ['Home and search']],
    ['super_admin', ['Home and search', 'Help questions', 'Preparation guides']],
  ])('shows %s only the tabs that are theirs', async (role, tabs) => {
    const { el } = await open(LISTS, [role]);
    expect([...el.querySelectorAll('nav a')].map((a) => a.textContent?.trim())).toEqual(tabs);
  });
});
