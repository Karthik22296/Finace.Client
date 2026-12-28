import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Loan } from '../../../../api/models/loan';
import { ToastService } from '../../../core/services/toast.service';
import { CollectionCreateComponent } from './collection-create.component';

describe('CollectionCreateComponent', () => {
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let dialogRef: jasmine.SpyObj<MatDialogRef<CollectionCreateComponent>>;
  let loan: Loan;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    loan = { loanId: 5, customerId: 12, balanceAmount: 500, dailyDueAmount: 50 } as Loan;
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    dialogRef = jasmine.createSpyObj<MatDialogRef<CollectionCreateComponent>>('MatDialogRef', ['close']);
    TestBed.configureTestingModule({
      imports: [CollectionCreateComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: ToastService, useValue: toast },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: loan }
      ]
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('clamps the initial amount to the outstanding balance when the daily due is higher', () => {
    loan.balanceAmount = 30;
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    expect(component.outstandingBalance).toBe(30);
    expect(component.collectionForm.controls.amountPaid.value).toBe(30);
  });

  it('uses the daily due when it is lower than the outstanding balance', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    expect(fixture.componentInstance.collectionForm.controls.amountPaid.value).toBe(50);
  });

  it('rejects collection when the loan has no outstanding balance', () => {
    loan.balanceAmount = 0;
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    fixture.componentInstance.onSubmit();
    expect(toast.error).toHaveBeenCalledWith('This loan has no outstanding balance.');
    expect(dialogRef.close).not.toHaveBeenCalled();
    http.expectNone(`${rootUrl}/api/collections`);
  });

  it('marks invalid form controls as touched without submitting', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    component.collectionForm.controls.amountPaid.setValue(0);
    component.onSubmit();
    expect(component.collectionForm.controls.amountPaid.touched).toBeTrue();
    expect(component.isLoading).toBeFalse();
    http.expectNone(`${rootUrl}/api/collections`);
  });

  it('submits a valid collection and closes the dialog on success', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    component.collectionForm.setValue({ amountPaid: 75, paymentMode: 1, remarks: 'Paid in cash' });

    component.onSubmit();

    const request = http.expectOne(`${rootUrl}/api/collections`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      loanId: 5,
      customerId: 12,
      amountPaid: 75,
      paymentMode: 1,
      remarks: 'Paid in cash'
    });
    request.flush(new Blob(['{}']));
    expect(toast.success).toHaveBeenCalledWith('Collection recorded successfully');
    expect(dialogRef.close).toHaveBeenCalledWith(true);
    expect(component.isLoading).toBeFalse();
  });

  it('shows an error and resets loading when the API rejects the collection', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    component.collectionForm.setValue({ amountPaid: 75, paymentMode: 1, remarks: '' });

    component.onSubmit();
    http.expectOne(`${rootUrl}/api/collections`).flush(new Blob(['Failed']), {
      status: 500,
      statusText: 'Server Error'
    });

    expect(toast.error).toHaveBeenCalledWith('Failed to record collection');
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(component.isLoading).toBeFalse();
  });

  it('prevents duplicate submissions while a request is in progress', () => {
    const fixture = TestBed.createComponent(CollectionCreateComponent);
    const component = fixture.componentInstance;
    component.collectionForm.setValue({ amountPaid: 75, paymentMode: 1, remarks: '' });

    component.isLoading = true;
    component.onSubmit();

    http.expectNone(`${rootUrl}/api/collections`);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('uses zero defaults when the loan balance and daily due are missing', () => {
    loan.balanceAmount = undefined;
    loan.dailyDueAmount = undefined;
    const fixture = TestBed.createComponent(CollectionCreateComponent);

    expect(fixture.componentInstance.outstandingBalance).toBe(0);
    expect(fixture.componentInstance.collectionForm.controls.amountPaid.value).toBe(0);
  });

  it('uses zero as the initial amount when daily due is zero', () => {
    loan.dailyDueAmount = 0;
    const fixture = TestBed.createComponent(CollectionCreateComponent);

    expect(fixture.componentInstance.collectionForm.controls.amountPaid.value).toBe(0);
  });

});
