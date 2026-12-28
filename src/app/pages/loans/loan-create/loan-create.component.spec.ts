import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { provideRouter, Router } from '@angular/router';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { ToastService } from '../../../core/services/toast.service';
import { Customer } from '../../../../api/models/customer';
import { LoanCreateComponent } from './loan-create.component';

async function waitForLoanCreate(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!condition()) {
    if (Date.now() - start > timeoutMs) throw new Error('Loan creation state did not settle.');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('LoanCreateComponent', () => {
  let fixture: ComponentFixture<LoanCreateComponent>;
  let component: LoanCreateComponent;
  let http: HttpTestingController;
  let router: Router;
  let location: jasmine.SpyObj<Location>;
  let toast: jasmine.SpyObj<ToastService>;
  const rootUrl = 'https://api.example.test';

  const activeCustomers: Customer[] = [
    { customerId: 42, fullName: 'Asha Kumar', isActive: true } as Customer,
    { customerId: 43, fullName: 'Bala Ravi', isActive: true } as Customer
  ];

  beforeEach(() => {
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    TestBed.configureTestingModule({
      imports: [LoanCreateComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: ToastService, useValue: toast },
        { provide: Location, useValue: location }
      ]
    });
    TestBed.overrideComponent(LoanCreateComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    fixture = TestBed.createComponent(LoanCreateComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  async function initialize(data: { customerId?: number } | null = null, records: Customer[] = activeCustomers): Promise<void> {
    (component as any).data = data;
    fixture.detectChanges();
    const request = http.expectOne(req =>
      req.url === `${rootUrl}/api/customers` && req.params.get('isActive') === 'true'
    );
    expect(request.request.method).toBe('GET');
    request.flush(new Blob([JSON.stringify(records)]));
    await waitForLoanCreate(() => component.customers.length === records.length);
  }

  function fillValidForm(): void {
    component.loanForm.setValue({
      customerId: 42,
      loanNumber: 'LN-2042',
      loanAmount: 10000,
      interestRate: 20,
      startDate: '2026-12-28'
    });
  }

  it('initializes the default loan values and calculates the 100-day daily due', async () => {
    await initialize();

    expect(component.defaultLoanNumber).toMatch(/^LN-\d{4}$/);
    expect(component.todayDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(component.loanForm.controls.loanAmount.value).toBe(10000);
    expect(component.loanForm.controls.interestRate.value).toBe(20);
    expect(component.dailyDueAmount).toBe(120);
    expect(component.customers).toEqual(activeCustomers);
    expect(component.isLoading).toBeFalse();
  });

  it('preselects a customer when the dialog supplies a customer ID', async () => {
    await initialize({ customerId: 43 });

    expect(component.loanForm.controls.customerId.value).toBe(43);
    expect(component.customers.map(customer => customer.customerId)).toEqual([42, 43]);
  });

  it('leaves customer selection empty when there is no dialog customer ID', async () => {
    await initialize(null);
    expect(component.loanForm.controls.customerId.value).toBeNull();
  });

  it('handles an empty active-customer response', async () => {
    await initialize(null, []);
    expect(component.customers).toEqual([]);
  });

  it('logs a customer-loading error without corrupting the loan form', async () => {
    await initialize();
    const log = spyOn(console, 'error');
    component.loadActiveCustomers();
    http.expectOne(req => req.url === `${rootUrl}/api/customers` && req.params.get('isActive') === 'true')
      .flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });

    expect(log).toHaveBeenCalled();
    expect(component.customers).toEqual(activeCustomers);
  });

  it('recalculates the daily due as principal and interest values change', async () => {
    await initialize();
    component.loanForm.patchValue({ loanAmount: 25000, interestRate: 10 });
    expect(component.dailyDueAmount).toBe(275);

    component.loanForm.patchValue({ loanAmount: 100, interestRate: 0 });
    expect(component.dailyDueAmount).toBe(1);
  });

  it('uses zero when principal or interest rate is null or non-numeric', async () => {
    await initialize();
    component.loanForm.patchValue({ loanAmount: null, interestRate: 20 });
    expect(component.dailyDueAmount).toBe(0);

    component.loanForm.patchValue({ loanAmount: 10000, interestRate: null });
    expect(component.dailyDueAmount).toBe(100);

    component.loanForm.patchValue({ loanAmount: 'not-a-number' as never, interestRate: 'not-a-number' as never });
    expect(component.dailyDueAmount).toBe(0);
  });

  it('does not submit an invalid loan form', async () => {
    await initialize();
    component.loanForm.patchValue({ customerId: null, loanNumber: '', loanAmount: 50 });

    component.onSubmit();

    expect(component.loanForm.invalid).toBeTrue();
    expect(component.isLoading).toBeFalse();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    http.expectNone(`${rootUrl}/api/loans`);
  });

  it('submits a valid loan with calculated daily due and navigates when used as a page', async () => {
    await initialize();
    fillValidForm();

    component.onSubmit();

    const request = http.expectOne(`${rootUrl}/api/loans`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      customerId: 42,
      loanNumber: 'LN-2042',
      loanAmount: 10000,
      dailyDueAmount: 120,
      startDate: '2026-12-28T00:00:00Z'
    });
    expect(component.isLoading).toBeTrue();
    request.flush(new Blob(['']));
    expect(component.isLoading).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Loan created successfully');
    expect(router.navigate).toHaveBeenCalledWith(['/loans']);
  });

  it('closes the dialog with success after a valid loan is created', async () => {
    await initialize({ customerId: 42 });
    const dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    (component as any).dialogRef = dialogRef;
    fillValidForm();

    component.onSubmit();

    http.expectOne(`${rootUrl}/api/loans`).flush(new Blob(['']));
    expect(dialogRef.close).toHaveBeenCalledWith(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('resets loading and displays an error when loan creation fails', async () => {
    await initialize();
    const log = spyOn(console, 'error');
    fillValidForm();

    component.onSubmit();
    http.expectOne(`${rootUrl}/api/loans`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.isLoading).toBeFalse();
    expect(log).toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Failed to create loan');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('cancels through the dialog when opened as a dialog', async () => {
    await initialize();
    const dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    (component as any).dialogRef = dialogRef;

    component.onCancel();

    expect(dialogRef.close).toHaveBeenCalledWith(false);
    expect(location.back).not.toHaveBeenCalled();
  });

  it('uses browser history when cancelled as a standalone page', async () => {
    await initialize();
    component.onCancel();
    expect(location.back).toHaveBeenCalled();
  });
});
