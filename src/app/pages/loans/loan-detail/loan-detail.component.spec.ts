import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { Location } from '@angular/common';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { LoanDetailComponent } from './loan-detail.component';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for asynchronous component state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('LoanDetailComponent', () => {
  let http: HttpTestingController;
  let router: Router;
  let location: jasmine.SpyObj<Location>;
  let params: Subject<ReturnType<typeof convertToParamMap>>;
  let fixture: ReturnType<typeof TestBed.createComponent<LoanDetailComponent>>;
  let component: LoanDetailComponent;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    params = new Subject();
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    TestBed.configureTestingModule({
      imports: [LoanDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable(), snapshot: { paramMap: convertToParamMap({ id: '1' }) } } },
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: Location, useValue: location }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(LoanDetailComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  it('loads a loan and clears the loading state', async () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '42' }));
    const loan = { loanId: 42, loanNumber: 'LN-042', customerId: 7, loanAmount: 5000 };
    http.expectOne(`${rootUrl}/api/loans/42`).flush(new Blob([JSON.stringify(loan)]));
    await waitFor(() => !component.isLoading);

    expect(component.loan).toEqual(jasmine.objectContaining(loan));
    expect(component.error).toBe('');
    expect(component.isLoading).toBeFalse();
  });

  it('rejects invalid route IDs without making an API request', () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '0' }));

    expect(component.loan).toBeNull();
    expect(component.error).toBe('Invalid loan ID.');
    expect(component.isLoading).toBeFalse();
    http.expectNone(request => request.url.includes('/api/loans/'));
  });

  it('reports an empty loan response', async () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '12' }));
    http.expectOne(`${rootUrl}/api/loans/12`).flush(null);
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(component.loan).toBeNull();
    expect(component.error).toBe('Loan details were not returned by the server.');
    expect(component.isLoading).toBeFalse();
  });

  it('reports server failures and resets loading', () => {
    fixture.detectChanges();
    params.next(convertToParamMap({ id: '12' }));
    http.expectOne(`${rootUrl}/api/loans/12`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.loan).toBeNull();
    expect(component.error).toBe('Unable to load this loan. Please try again.');
    expect(component.isLoading).toBeFalse();
  });

  it('uses browser history for the back action', () => {
    fixture.detectChanges();
    spyOnProperty(window.history, 'length', 'get').and.returnValue(2);
    component.goBack();
    expect(location.back).toHaveBeenCalled();
  });

  it('falls back to the loans list when there is no browser history', () => {
    fixture.detectChanges();
    spyOnProperty(window.history, 'length', 'get').and.returnValue(1);
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));

    component.goBack();

    expect(navigate).toHaveBeenCalledWith(['/loans']);
  });

  it('ignores invalid explicit loan IDs when loadLoan is called directly', () => {
    component.loadLoan(0);
    component.loadLoan(-1);
    component.loadLoan(1.5);
    http.expectNone(req => req.url.includes('/api/loans/'));
  });

  it('uses the route snapshot ID when loadLoan is called without an argument', async () => {
    component.loadLoan();
    http.expectOne(`${rootUrl}/api/loans/1`).flush(new Blob([JSON.stringify({ loanId: 1, loanNumber: 'LN-001' })]));
    await waitFor(() => !component.isLoading);
    expect(component.loan?.loanId).toBe(1);
  });

});
