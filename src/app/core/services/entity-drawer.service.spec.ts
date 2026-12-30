import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { EntityDrawerService } from './entity-drawer.service';

describe('EntityDrawerService', () => {
  let service: EntityDrawerService;
  let events$: Subject<NavigationEnd>;

  beforeEach(() => {
    events$ = new Subject<NavigationEnd>();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: Router,
          useValue: { events: events$.asObservable() }
        }
      ]
    });
    service = TestBed.inject(EntityDrawerService);
  });

  it('starts closed with no active entity', () => {
    expect(service.isOpen()).toBeFalse();
    expect(service.current()).toBeNull();
    expect(service.canGoBack()).toBeFalse();
    expect(service.fullPageUrl()).toBeNull();
  });

  it('opens a customer and drills into a loan with back navigation', () => {
    service.openCustomer(5);
    expect(service.isOpen()).toBeTrue();
    expect(service.activeCustomerId()).toBe(5);
    expect(service.activeLoanId()).toBeNull();
    expect(service.fullPageUrl()).toBe('/customers/5');
    expect(service.canGoBack()).toBeFalse();

    service.openLoan(12, true);
    expect(service.activeLoanId()).toBe(12);
    expect(service.activeCustomerId()).toBeNull();
    expect(service.fullPageUrl()).toBe('/loans/12');
    expect(service.canGoBack()).toBeTrue();

    service.back();
    expect(service.activeCustomerId()).toBe(5);
    expect(service.canGoBack()).toBeFalse();
  });

  it('replaces the stack when opening from a table row without push', () => {
    service.openCustomer(1);
    service.openLoan(2, true);
    service.openCustomer(9);

    expect(service.activeCustomerId()).toBe(9);
    expect(service.canGoBack()).toBeFalse();
  });

  it('ignores invalid IDs and deduplicates consecutive identical pushes', () => {
    service.openCustomer(0);
    service.openLoan(-3);
    expect(service.isOpen()).toBeFalse();

    service.openCustomer(4);
    service.openCustomer(4, true);
    expect(service.canGoBack()).toBeFalse();
  });

  it('closes automatically on route navigation', () => {
    service.openLoan(7);
    expect(service.isOpen()).toBeTrue();

    events$.next(new NavigationEnd(1, '/loans', '/loans'));
    expect(service.isOpen()).toBeFalse();
  });
});
