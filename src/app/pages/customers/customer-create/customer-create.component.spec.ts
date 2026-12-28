import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Location } from '@angular/common';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { CustomerDocument, CustomerDocumentService } from '../../../core/services/customer-document.service';
import { ToastService } from '../../../core/services/toast.service';
import { CustomerCreateComponent } from './customer-create.component';

async function waitForCustomerState(check: () => boolean): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > 2000) throw new Error('Customer creation state did not settle.');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('CustomerCreateComponent', () => {
  let http: HttpTestingController;
  let component: CustomerCreateComponent;
  let router: Router;
  let location: jasmine.SpyObj<Location>;
  let toast: jasmine.SpyObj<ToastService>;
  let docs: jasmine.SpyObj<CustomerDocumentService>;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    location = jasmine.createSpyObj<Location>('Location', ['back']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    docs = jasmine.createSpyObj<CustomerDocumentService>('CustomerDocumentService', ['uploadDocument']);
    docs.uploadDocument.and.returnValue(of({ id: 1, customerId: 1, documentType: 'ID_PROOF', documentPath: '/doc', originalFileName: 'doc.png', uploadedAt: '2026-01-01' } as CustomerDocument));
    TestBed.configureTestingModule({
      imports: [CustomerCreateComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: Location, useValue: location },
        { provide: ToastService, useValue: toast },
        { provide: CustomerDocumentService, useValue: docs }
      ]
    });
    TestBed.overrideComponent(CustomerCreateComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component = TestBed.createComponent(CustomerCreateComponent).componentInstance;
  });

  afterEach(() => http.verify());

  function fillStepOne(): void {
    component.customerForm.patchValue({
      fullName: 'Asha Kumar', dateOfBirth: new Date(1995, 5, 15),
      mobileNumber: '9876543210', addressLine1: '12 Main Road',
      city: 'Hosur', state: 'Tamil Nadu', pincode: '635109', branchId: 7
    });
  }

  function fillForm(): void {
    component.customerForm.patchValue({
      customerType: 'Individual', title: 'Ms.', fullName: 'Asha Kumar',
      dateOfBirth: new Date(1995, 5, 15), gender: 'Female',
      mobileNumber: '9876543210', alternateNumber: '9123456780',
      addressLine1: '12 Main Road', addressLine2: 'Near bus stand',
      city: 'Hosur', state: 'Tamil Nadu', pincode: '635109',
      branchId: 7, idType: 'Aadhaar Card', idNumber: '123456789012'
    });
  }

  it('loads active branches and preselects the single available branch', async () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob([JSON.stringify([
      { branchId: 7, branchName: 'Hosur', isActive: true },
      { branchId: 8, branchName: 'Closed', isActive: false }
    ])]));
    await waitForCustomerState(() => component.branches.length === 1);
    expect(component.branches).toEqual([{ id: 7, name: 'Hosur' }]);
    expect(component.customerForm.controls.branchId.value).toBe(7);
    expect(component.selectedBranchName).toBe('Hosur');
  });

  it('reports branch loading errors and uses the select placeholder when no branch is selected', () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/branches`).flush(new Blob(['error']), { status: 500, statusText: 'Server Error' });
    expect(toast.error).toHaveBeenCalledWith('Unable to load branches. Please try again.');
    expect(component.selectedBranchName).toBe('Select branch');
  });

  it('toggles sensitive ID number visibility', () => {
    expect(component.isIdNumberVisible).toBeFalse();
    component.toggleIdNumberVisibility();
    expect(component.isIdNumberVisible).toBeTrue();
    component.toggleIdNumberVisibility();
    expect(component.isIdNumberVisible).toBeFalse();
  });

  it('validates step one and advances only when its required fields are valid', () => {
    component.nextStep();
    expect(component.currentStep).toBe(1);
    expect(component.customerForm.controls.fullName.touched).toBeTrue();
    expect(toast.error).toHaveBeenCalledWith('Please fill in all required Step 1 fields correctly.');
    fillStepOne();
    component.nextStep();
    expect(component.currentStep).toBe(2);
  });

  it('requires ID details and an ID proof file before advancing to review', () => {
    fillStepOne();
    component.nextStep();
    component.nextStep();
    expect(toast.error).toHaveBeenCalledWith('Please select ID Type and enter ID Number.');
    component.customerForm.patchValue({ idType: 'Aadhaar Card', idNumber: '123456789012' });
    component.nextStep();
    expect(toast.error).toHaveBeenCalledWith('Please upload an ID proof document.');
    component.idProofFile = { name: 'id.png', size: '1 KB', rawFile: new File(['id'], 'id.png') };
    component.nextStep();
    expect(component.currentStep).toBe(3);
  });

  it('allows moving backward and navigating to earlier steps', () => {
    component.currentStep = 3;
    component.goToStep(1);
    expect(component.currentStep).toBe(1);
    component.currentStep = 2;
    component.prevStep();
    expect(component.currentStep).toBe(1);
    component.prevStep();
    expect(component.currentStep).toBe(1);
  });

  it('accepts image files and rejects unsupported photo extensions', () => {
    const photo = new File(['photo'], 'profile.png', { type: 'image/png' });
    component.onPhotoSelected({ target: { files: [photo], value: 'profile.png' } } as unknown as Event);
    expect(component.profilePhotoFile).toBe(photo);
    const input = { files: [new File(['x'], 'profile.gif')], value: 'profile.gif' };
    component.onPhotoSelected({ target: input } as unknown as Event);
    expect(input.value).toBe('');
    expect(toast.error).toHaveBeenCalledWith('Choose a JPG, PNG file up to 2MB.');
  });

  it('accepts PDF ID proof documents and removes a previously selected proof', () => {
    const pdf = new File(['proof'], 'proof.pdf', { type: 'application/pdf' });
    component.onIdProofSelected({ target: { files: [pdf], value: 'proof.pdf' } } as unknown as Event);
    expect(component.idProofFile?.rawFile).toBe(pdf);
    component.removeIdProof();
    expect(component.idProofFile).toBeNull();
  });

  it('adds, attaches and removes additional documents', () => {
    component.addAnotherDocument();
    expect(component.additionalDocs.length).toBe(1);
    const file = new File(['bank'], 'bank.pdf');
    component.onAdditionalDocSelected({ target: { files: [file] } } as unknown as Event, 0);
    expect(component.additionalDocs[0].file?.rawFile).toBe(file);
    component.onAdditionalDocSelected({ target: { files: [file] } } as unknown as Event, 5);
    component.removeAdditionalDoc(0);
    expect(component.additionalDocs).toEqual([]);
  });

  it('rejects an invalid customer form without sending an API request', () => {
    component.onSubmit();
    expect(component.customerForm.touched).toBeTrue();
    expect(component.isLoading).toBeFalse();
    expect(toast.error).toHaveBeenCalledWith('Please fill in all required fields.');
    http.expectNone(`${rootUrl}/api/customers`);
  });

  it('creates a customer, reports missing customer IDs, and handles API errors', async () => {
    fillForm();
    component.onSubmit();
    const request = http.expectOne(`${rootUrl}/api/customers`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual(jasmine.objectContaining({
      fullName: 'Ms. Asha Kumar', mobileNumber: '9876543210',
      address: '12 Main Road, Near bus stand, Hosur, Tamil Nadu, 635109', branchId: 7
    }));
    request.flush(new Blob([JSON.stringify({ customerId: 77 })]));
    await waitForCustomerState(() => !component.isLoading);
    expect(router.navigate).toHaveBeenCalledWith(['/customers']);

    fillForm();
    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify({ fullName: 'No ID' })]));
    await waitForCustomerState(() => !component.isLoading);
    expect(toast.error).toHaveBeenCalledWith(jasmine.stringMatching(/API did not return its ID/));

    fillForm();
    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });
    expect(toast.error).toHaveBeenCalledWith('Failed to create customer profile');
    expect(component.isLoading).toBeFalse();
  });

  it('uploads the selected profile photo and ID proof after the customer is created', async () => {
    fillForm();
    component.profilePhotoFile = new File(['photo'], 'profile.jpg');
    component.idProofFile = { name: 'id.png', size: '1 KB', rawFile: new File(['id'], 'id.png') };
    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify({ customerId: 42 })]));
    await waitForCustomerState(() => !component.isLoading);
    expect(docs.uploadDocument).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledWith('Customer and documents saved successfully');
  });

  it('uses browser history when the customer creation page is cancelled', () => {
    component.onCancel();
    expect(location.back).toHaveBeenCalled();
  });

  it('advances forward through steps only from the expected previous step', () => {
    fillStepOne();
    component.goToStep(2);
    expect(component.currentStep).toBe(2);

    component.customerForm.patchValue({ idType: 'Aadhaar Card', idNumber: '123456789012' });
    component.idProofFile = { name: 'id.png', size: '1 KB', rawFile: new File(['id'], 'id.png') };
    component.goToStep(3);
    expect(component.currentStep).toBe(3);

    component.currentStep = 1;
    component.goToStep(3);
    expect(component.currentStep).toBe(1);
    component.currentStep = 2;
    component.goToStep(2);
    expect(component.currentStep).toBe(2);
  });

  it('ignores photo, ID and additional-document events without a selected file', () => {
    component.profilePhotoFile = null;
    component.idProofFile = null;
    component.onPhotoSelected({ target: { files: [], value: '' } } as unknown as Event);
    component.onIdProofSelected({ target: { files: [], value: '' } } as unknown as Event);
    component.addAnotherDocument();
    component.onAdditionalDocSelected({ target: { files: [], value: '' } } as unknown as Event, 0);

    expect(component.profilePhotoFile).toBeNull();
    expect(component.idProofFile).toBeNull();
    expect(component.additionalDocs[0].file).toBeNull();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('rejects unsupported and oversized ID documents and additional documents', () => {
    const missingExtension = { files: [new File(['x'], 'identity')], value: 'identity' };
    component.onIdProofSelected({ target: missingExtension } as unknown as Event);
    expect(missingExtension.value).toBe('');

    const oversized = { files: [new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'large.pdf')], value: 'large.pdf' };
    component.onIdProofSelected({ target: oversized } as unknown as Event);
    expect(oversized.value).toBe('');
    expect(toast.error).toHaveBeenCalledWith('Choose a JPG, PNG or PDF file up to 2MB.');

    component.addAnotherDocument();
    const invalidAdditional = { files: [new File(['x'], 'statement.exe')], value: 'statement.exe' };
    component.onAdditionalDocSelected({ target: invalidAdditional } as unknown as Event, 0);
    expect(invalidAdditional.value).toBe('');
    expect(component.additionalDocs[0].file).toBeNull();
  });

  it('uses the numeric customer ID response format and completes through the dialog', async () => {
    const dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    (component as any).dialogRef = dialogRef;
    fillForm();

    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob(['42']));
    await waitForCustomerState(() => !component.isLoading);

    expect(dialogRef.close).toHaveBeenCalledWith(true);
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('converts rejected document-upload observables into partial-upload failures', async () => {
    docs.uploadDocument.and.returnValue(throwError(() => new Error('upload failed')));
    fillForm();
    component.profilePhotoFile = new File(['photo'], 'profile.jpg');

    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify({ customerId: 43 })]));
    await waitForCustomerState(() => !component.isLoading);

    expect(docs.uploadDocument).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith(jasmine.stringMatching(/1 document upload\(s\) failed/));
    expect(router.navigate).toHaveBeenCalledWith(['/customers']);
  });

  it('closes the dialog with false when cancelling customer creation inside a dialog', () => {
    const dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    (component as any).dialogRef = dialogRef;

    component.onCancel();

    expect(dialogRef.close).toHaveBeenCalledWith(false);
    expect(location.back).not.toHaveBeenCalled();
  });


  it('uploads additional documents and reports successful completion when all uploads pass', async () => {
    fillForm();
    component.additionalDocs = [{
      id: 1,
      docType: 'Bank Statement',
      file: { name: 'statement.pdf', size: '1 KB', rawFile: new File(['statement'], 'statement.pdf') }
    }];
    docs.uploadDocument.and.returnValue(of({
      id: 1, customerId: 44, documentType: 'BANK', documentPath: '/bank',
      originalFileName: 'statement.pdf', uploadedAt: '2026-01-01'
    } as CustomerDocument));

    component.profilePhotoFile = new File(['photo'], 'profile.jpg');
    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify({ customerId: 44 })]));
    await waitForCustomerState(() => !component.isLoading);

    expect(docs.uploadDocument).toHaveBeenCalledTimes(2);
    expect(docs.uploadDocument).toHaveBeenCalledWith(44, jasmine.any(File), 'Bank Statement');
    expect(toast.success).toHaveBeenCalledWith('Customer and documents saved successfully');
  });

  it('keeps the uploaded-document flow empty when optional documents are not selected', async () => {
    fillForm();
    component.profilePhotoFile = null;
    component.idProofFile = null;
    component.additionalDocs = [{ id: 1, docType: 'Bank Statement', file: null }];

    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify({ customerId: 45 })]));
    await waitForCustomerState(() => !component.isLoading);

    expect(docs.uploadDocument).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/customers']);
  });


  it('ignores a duplicate submit while a customer creation request is active', () => {
    fillForm();
    component.isLoading = true;

    component.onSubmit();

    expect(component.isLoading).toBeTrue();
    expect(toast.error).not.toHaveBeenCalled();
    http.expectNone(`${rootUrl}/api/customers`);
  });

  it('sends a null alternate number when the optional field is empty', async () => {
    fillForm();
    component.customerForm.patchValue({ alternateNumber: '' });

    component.onSubmit();

    const request = http.expectOne(`${rootUrl}/api/customers`);
    expect(request.request.body.alternateNumber).toBeNull();
    request.flush(new Blob([JSON.stringify({ customerId: 46 })]));
    await waitForCustomerState(() => !component.isLoading);
  });

  it('accepts PDF only for ID proof and rejects it for a profile photo', () => {
    const pdf = new File(['proof'], 'proof.pdf', { type: 'application/pdf' });
    expect((component as any).isAllowedUpload(pdf, true)).toBeTrue();
    expect((component as any).isAllowedUpload(pdf, false)).toBeFalse();

    const jpeg = new File(['image'], 'image.jpeg', { type: 'image/jpeg' });
    expect((component as any).isAllowedUpload(jpeg, false)).toBeTrue();

    const noExtension = new File(['x'], 'identity');
    expect((component as any).isAllowedUpload(noExtension, true)).toBeFalse();
  });

  it('skips additional document entries whose files do not have a raw file', async () => {
    fillForm();
    component.additionalDocs = [
      { id: 1, docType: 'Income Proof', file: null },
      { id: 2, docType: 'Bank Statement', file: { name: 'empty.pdf', size: '0 KB' } }
    ];

    component.onSubmit();
    http.expectOne(`${rootUrl}/api/customers`).flush(new Blob([JSON.stringify({ customerId: 47 })]));
    await waitForCustomerState(() => !component.isLoading);

    expect(docs.uploadDocument).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/customers']);
  });

});
