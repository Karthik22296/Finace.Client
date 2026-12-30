import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { NavigationHistoryService } from './navigation-history.service';

describe('NavigationHistoryService', () => {
  let service: NavigationHistoryService;
  let events$: Subject<NavigationEnd>;
  let navigateByUrl: jasmine.Spy;

  beforeEach(() => {
    events$ = new Subject<NavigationEnd>();
    navigateByUrl = jasmine.createSpy('navigateByUrl').and.returnValue(Promise.resolve(true));
    TestBed.configureTestingModule({
      providers: [
        {
          provide: Router,
          useValue: {
            url: '/loans/2',
            events: events$.asObservable(),
            navigateByUrl
          }
        }
      ]
    });
    service = TestBed.inject(NavigationHistoryService);
  });

  it('tracks previous in-app URL and pops back to loan details from customer details', () => {
    expect(service.canGoBack()).toBeFalse();
    expect(service.previousUrl()).toBeNull();

    events$.next(new NavigationEnd(1, '/customers/5', '/customers/5'));
    expect(service.canGoBack()).toBeTrue();
    expect(service.previousUrl()).toBe('/loans/2');

    service.goBack('/customers');
    expect(navigateByUrl).toHaveBeenCalledWith('/loans/2');
    expect(service.canGoBack()).toBeFalse();
  });

  it('ignores duplicate consecutive navigations and login route', () => {
    events$.next(new NavigationEnd(1, '/loans/2', '/loans/2'));
    events$.next(new NavigationEnd(2, '/login', '/login'));
    expect(service.canGoBack()).toBeFalse();
  });

  it('uses the fallback route when there is no prior in-app history', () => {
    service.goBack('/customers');
    expect(navigateByUrl).toHaveBeenCalledWith('/customers');
  });
});
