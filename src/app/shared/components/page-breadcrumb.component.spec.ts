import { TestBed } from '@angular/core/testing';
import { NavigationEnd, provideRouter, Router } from '@angular/router';
import { PageBreadcrumbComponent } from './page-breadcrumb.component';

describe('PageBreadcrumbComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<PageBreadcrumbComponent>>;
  let component: PageBreadcrumbComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [PageBreadcrumbComponent], providers: [provideRouter([])] });
    fixture = TestBed.createComponent(PageBreadcrumbComponent);
    component = fixture.componentInstance;
  });

  it('resolves the dashboard and customer routes', () => {
    const resolve = (component as unknown as { resolveCrumbs: (url: string) => unknown[] }).resolveCrumbs.bind(component);
    expect(resolve('/')).toEqual([{ label: 'Dashboard' }]);
    expect(resolve('/dashboard')).toEqual([{ label: 'Dashboard' }]);
    expect(resolve('/customers')).toEqual([{ label: 'Customers' }]);
    expect(resolve('/customers/new')).toEqual([{ label: 'Customers', link: '/customers' }, { label: 'New Customer' }]);
    expect(resolve('/customers/25')).toEqual([{ label: 'Customers', link: '/customers' }, { label: 'Customer Details' }]);
  });

  it('resolves loan, collection and report routes', () => {
    const resolve = (component as unknown as { resolveCrumbs: (url: string) => unknown[] }).resolveCrumbs.bind(component);
    expect(resolve('/loans')).toEqual([{ label: 'Loans' }]);
    expect(resolve('/loans/9')).toEqual([{ label: 'Loans', link: '/loans' }, { label: 'Loan Details' }]);
    expect(resolve('/collections/route')).toEqual([{ label: 'Collections' }, { label: 'Daily Route' }]);
    expect(resolve('/collections/verify')).toEqual([{ label: 'Collections', link: '/collections/route' }, { label: 'Verification' }]);
    expect(resolve('/reports')).toEqual([{ label: 'Reports' }]);
  });

  it('formats labels for unknown routes and ignores query strings and fragments', () => {
    const resolve = (component as unknown as { resolveCrumbs: (url: string) => unknown[] }).resolveCrumbs.bind(component);
    expect(resolve('/branch-details/loan-setup?tab=active#top')).toEqual([
      { label: 'Branch Details', link: '/branch-details' },
      { label: 'Loan Setup' }
    ]);
  });

  it('overrides only the last item when a custom label is provided', () => {
    fixture.componentRef.setInput('currentLabel', '  Customer Overview  ');
    expect(component.items()).toEqual([{ label: 'Customer Overview' }]);
  });
  it('updates the breadcrumb when a successful navigation event arrives', () => {
    const router = TestBed.inject(Router);
    (router.events as unknown as { next: (event: unknown) => void }).next(
      new NavigationEnd(1, '/customers', '/customers')
    );

    expect(component.items()).toEqual([{ label: 'Customers' }]);
  });

  it('formats multiple segments in an unknown route and links all parent segments', () => {
    const resolve = (component as unknown as { resolveCrumbs: (url: string) => unknown[] }).resolveCrumbs.bind(component);
    expect(resolve('/branch-details/loan-setup/review-step')).toEqual([
      { label: 'Branch Details', link: '/branch-details' },
      { label: 'Loan Setup', link: '/branch-details/loan-setup' },
      { label: 'Review Step' }
    ]);
  });


  it('leaves parent labels unchanged when overriding the final breadcrumb', () => {
    const router = TestBed.inject(Router);
    (router.events as unknown as { next: (event: unknown) => void }).next(
      new NavigationEnd(2, '/customers/new', '/customers/new')
    );
    fixture.componentRef.setInput('currentLabel', 'Create Profile');

    expect(component.items()).toEqual([
      { label: 'Customers', link: '/customers' },
      { label: 'Create Profile' }
    ]);
  });

  it('computes back button visibility and delegates back navigation with fallback url', () => {
    const router = TestBed.inject(Router);
    (router.events as unknown as { next: (event: unknown) => void }).next(
      new NavigationEnd(3, '/dashboard', '/dashboard')
    );
    expect(component.showBackButton()).toBeFalse();
    expect(component.fallbackBackUrl()).toBe('/dashboard');

    (router.events as unknown as { next: (event: unknown) => void }).next(
      new NavigationEnd(4, '/settings/setup', '/settings/setup')
    );
    expect(component.showBackButton()).toBeTrue();
    expect(component.fallbackBackUrl()).toBe('/dashboard');

    (router.events as unknown as { next: (event: unknown) => void }).next(
      new NavigationEnd(5, '/customers/42', '/customers/42')
    );
    expect(component.fallbackBackUrl()).toBe('/customers');

    const navHistory = (component as unknown as { navHistory: { goBack: (fallback: string) => void } }).navHistory;
    const goBackSpy = spyOn(navHistory, 'goBack');
    component.onBack();
    expect(goBackSpy).toHaveBeenCalledWith('/customers');
  });

});
