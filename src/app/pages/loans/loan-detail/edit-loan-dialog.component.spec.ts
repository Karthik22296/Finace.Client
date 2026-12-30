import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Loan } from '../../../../api/models/loan';
import {
  EditLoanDialogComponent,
  EditLoanDialogData,
  EditLoanDialogResult
} from './edit-loan-dialog.component';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for async loan dialog state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('EditLoanDialogComponent', () => {
  const rootUrl = 'https://api.example.test';
  let http: HttpTestingController;
  let dialogRef: jasmine.SpyObj<MatDialogRef<EditLoanDialogComponent, EditLoanDialogResult>>;

  function setup(overrides: Partial<Loan> = {}) {
    dialogRef = jasmine.createSpyObj<MatDialogRef<EditLoanDialogComponent, EditLoanDialogResult>>(
      'MatDialogRef',
      ['close']
    );
    const loan: Loan = {
      loanId: 42,
      loanNumber: 'LN-042',
      dailyDueAmount: 200,
      balanceAmount: 1500,
      isClosed: false,
      ...overrides
    };

    TestBed.configureTestingModule({
      imports: [EditLoanDialogComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { loan, customerName: 'Asha' } satisfies EditLoanDialogData }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(EditLoanDialogComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  afterEach(() => http.verify());

  it('seeds dailyDueAmount and isClosed and warns when closing with remaining balance', () => {
    const { component } = setup({ dailyDueAmount: 250, balanceAmount: 1200, isClosed: false });

    expect(component.form.controls.dailyDueAmount.value).toBe(250);
    expect(component.isClosingWithBalance()).toBeFalse();

    component.form.controls.isClosed.setValue(true);
    expect(component.isClosingWithBalance()).toBeTrue();
  });

  it('does not warn when closing a loan with zero balance', () => {
    const { component } = setup({ balanceAmount: 0, isClosed: false });
    component.form.controls.isClosed.setValue(true);
    expect(component.isClosingWithBalance()).toBeFalse();
  });

  it('enforces dailyDueAmount minimum of 1', () => {
    const { component } = setup();
    component.form.controls.dailyDueAmount.setValue(0);

    component.submit();

    expect(component.form.controls.dailyDueAmount.hasError('min')).toBeTrue();
    http.expectNone(`${rootUrl}/api/loans/42`);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('submits updated loan values and closes with the response payload', async () => {
    const { component } = setup();
    component.form.setValue({ dailyDueAmount: 300, isClosed: true });

    component.submit();

    const req = http.expectOne(`${rootUrl}/api/loans/42`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ dailyDueAmount: 300, isClosed: true });

    const updated = { loanId: 42, loanNumber: 'LN-042', dailyDueAmount: 300, isClosed: true };
    req.flush(new Blob([JSON.stringify(updated)]));

    await waitFor(() => dialogRef.close.calls.any());
    expect(dialogRef.close).toHaveBeenCalledWith(updated);
    expect(component.isSaving()).toBeFalse();
  });

  it('displays an inline error banner when the update fails', async () => {
    const { component } = setup();
    component.submit();

    const req = http.expectOne(`${rootUrl}/api/loans/42`);
    req.flush(new Blob([JSON.stringify({ message: 'Loan update rejected.' })]), {
      status: 400,
      statusText: 'Bad Request'
    });

    await waitFor(() => component.errorMessage() !== null);
    expect(component.errorMessage()).toBe('Loan update rejected.');
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('sets an error message if loanId is missing', () => {
    const { component } = setup({ loanId: undefined });
    component.submit();

    expect(component.errorMessage()).toBe('Loan identifier is missing.');
    http.expectNone(req => req.method === 'PUT');
  });
});
