import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it } from 'vitest';
import { ALL_STAFF_ROLES } from '../../../testing/staff-roles';
import { StaffStateService } from '../../core/state/staff-state.service';
import { unsavedRangesGuard } from '../lab/guards/unsaved-ranges.guard';
import { routes } from './content.routes';

@Component({ template: '' })
class BlankComponent {}

/** Where somebody ends up who opens an address of these pages. */
async function landing(role: string, url: string): Promise<string> {
  const hasRole = (...wanted: string[]) => role === 'super_admin' || wanted.includes(role);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: StaffStateService,
        useValue: { hasRole, roles: () => [role], isPartnerLab: () => false },
      },
      provideRouter([
        {
          path: 'content',
          children: routes.map((route) =>
            route.loadComponent
              ? { ...route, loadComponent: undefined, canDeactivate: [], component: BlankComponent }
              : route,
          ),
        },
        { path: 'no-access', component: BlankComponent },
      ]),
    ],
  });
  await RouterTestingHarness.create(url);
  return TestBed.inject(Router).url;
}

describe('The pages "Home & help texts"', () => {
  const HOME = ['super_admin', 'marketing', 'catalog_manager'];
  const HELP = ['super_admin', 'support'];

  it.each(ALL_STAFF_ROLES)('%s opens only their own pages', async (role) => {
    for (const [url, allowed] of [
      ['/content/home', HOME],
      ['/content/help', HELP],
      ['/content/guides', HELP],
    ] as const) {
      TestBed.resetTestingModule();
      expect(await landing(role, url)).toBe(allowed.includes(role) ? url : '/no-access');
    }
  });

  it.each([
    ['super_admin', '/content/home'],
    ['marketing', '/content/home'],
    ['catalog_manager', '/content/home'],
    ['support', '/content/help'],
  ])('the menu entry brings %s to %s', async (role, url) => {
    expect(await landing(role, '/content')).toBe(url);
  });

  it('every page asks before unsaved changes are lost', () => {
    const pages = routes.filter((route) => route.loadComponent);
    expect(pages.map((page) => page.path)).toEqual(['home', 'help', 'guides']);
    for (const page of pages) expect(page.canDeactivate).toEqual([unsavedRangesGuard]);
  });
});
