import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ApiConfiguration } from '../../../../api/api-configuration';
import {
  EditCustomerDialogComponent,
  EditCustomerDialogData,
  EditCustomerDialogResult,
  EditableCustomer
} from './edit-customer-dialog.component';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) {
      throw new Error('Timed out waiting for async dialog state.');
    }
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('EditCustomerDialogComponent', () => {
  const rootUrl = 'https://api.example.test';
  let http: HttpTestingController;
  let dialogRef: jasmine.SpyObj<MatDialogRef<EditCustomerDialogComponent, EditCustomerDialogResult>>;

  function setup(overrides: Partial<EditableCustomer> = {}) {
    dialogRef = jasmine.createSpyObj<MatDialogRef<EditCustomerDialogComponent, EditCustomerDialogResult>>(
      'MatDialogRef',
      ['close']
    );
    const customer: EditableCustomer = {
      customerId: 12,
      fullName: 'Asha Kumar',
      mobileNumber: '9876543210',
      alternateNumber: '9123456789',
      address: '12 Main St',
      dateOfBirth: '1992-04-15T00:00:00Z',
      gender: 'Female',
      occupationType: 'Retailer',
      idProofType: 'Aadhaar Card',
      idProofNumber: '123456789012',
      branchId: 2,
      branch: { branchId: 2, branchName: 'North Branch', place: 'North' },
      isActive: true,
      shopAddress: 'Shop 4',
      guarantorName: 'Ravi',
      guarantorMobile: '9988776655',
      guarantorAddress: '88 Market Rd',
      ...overrides
    };

    TestBed.configureTestingModule({
      imports: [EditCustomerDialogComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: MAT_DIALOG_DATA, useValue: { customer } satisfies EditCustomerDialogData }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(EditCustomerDialogComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  afterEach(() => http.verify());

  it('seeds all customer fields and loads branches preserving custom options', async () => {
    const { component } = setup();
    const branchReq = http.expectOne(`${rootUrl}/api/branches`);
    branchReq.flush(new Blob([JSON.stringify([
      { branchId: 1, branchName: 'Central', isActive: true },
      { branchId: 2, branchName: 'North Branch', isActive: false },
      { branchId: 3, branchName: 'Old Inactive', isActive: false }
    ])]));

    await waitFor(() => !component.isLoadingBranches());

    expect(component.form.controls.fullName.value).toBe('Asha Kumar');
    expect(component.form.controls.dateOfBirth.value).toBe('1992-04-15');
    expect(component.form.controls.shopAddress.value).toBe('Shop 4');
    expect(component.form.controls.guarantorName.value).toBe('Ravi');
    expect(component.occupationOptions()).toContain('Retailer');
    expect(component.branches().map(b => b.branchId)).toEqual([1, 2]);
  });

  it('keeps the assigned branch and shows a warning if branch loading fails', () => {
    const { component } = setup();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob(['failed']), { status: 500, statusText: 'Error' });

    expect(component.isLoadingBranches()).toBeFalse();
    expect(component.branches().map(b => b.branchId)).toEqual([2]);
    expect(component.branchLoadError()).toContain('Unable to refresh branch list');
  });

  it('validates required and 10-digit mobile fields before submitting', () => {
    const { component } = setup();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob(['[]']));

    component.form.controls.fullName.setValue('   ');
    component.form.controls.mobileNumber.setValue('12345');
    component.form.controls.guarantorMobile.setValue('999');

    component.submit();

    expect(component.form.controls.fullName.hasError('pattern')).toBeTrue();
    expect(component.form.controls.mobileNumber.hasError('pattern')).toBeTrue();
    expect(component.form.controls.guarantorMobile.hasError('pattern')).toBeTrue();
    http.expectNone(`${rootUrl}/api/customers/12`);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('submits the trimmed update payload and closes with the updated customer', async () => {
    const { component } = setup();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob([JSON.stringify([
      { branchId: 2, branchName: 'North Branch', isActive: true }
    ])]));

    component.form.patchValue({
      fullName: '  Asha Devi  ',
      alternateNumber: '',
      isActive: false,
      shopAddress: '  New Shop 9  ',
      guarantorAddress: ''
    });

    component.submit();

    const req = http.expectOne(`${rootUrl}/api/customers/12`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({
      fullName: 'Asha Devi',
      mobileNumber: '9876543210',
      alternateNumber: null,
      address: '12 Main St',
      dateOfBirth: '1992-04-15',
      gender: 'Female',
      occupationType: 'Retailer',
      idProofType: 'Aadhaar Card',
      idProofNumber: '123456789012',
      branchId: 2,
      isActive: false,
      shopAddress: 'New Shop 9',
      guarantorName: 'Ravi',
      guarantorMobile: '9988776655',
      guarantorAddress: null
    });

    const updated = { customerId: 12, fullName: 'Asha Devi', mobileNumber: '9876543210', isActive: false };
    req.flush(new Blob([JSON.stringify(updated)]));

    await waitFor(() => dialogRef.close.calls.any());
    expect(dialogRef.close).toHaveBeenCalledWith(updated);
    expect(component.isSaving()).toBeFalse();
  });

  it('shows an inline error banner when updating fails and keeps the dialog open', async () => {
    const { component } = setup();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob(['[]']));

    component.submit();

    const req = http.expectOne(`${rootUrl}/api/customers/12`);
    req.flush(new Blob([JSON.stringify({ message: 'Duplicate mobile number.' })]), {
      status: 400,
      statusText: 'Bad Request'
    });

    await waitFor(() => component.errorMessage() !== null);
    expect(component.errorMessage()).toBe('Duplicate mobile number.');
    expect(component.isSaving()).toBeFalse();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('sets an error message if the customer ID is missing', () => {
    const { component } = setup({ customerId: undefined });
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob(['[]']));

    component.submit();

    expect(component.errorMessage()).toBe('Customer identifier is missing.');
    http.expectNone(req => req.method === 'PUT');
  });
});
