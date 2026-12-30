import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Customer } from '../../../../api/models/customer';
import { CustomerDocument, CustomerDocumentService } from '../../../core/services/customer-document.service';
import { ToastService } from '../../../core/services/toast.service';
import { CustomerDetailComponent } from './customer-detail.component';
import { EditCustomerDialogComponent } from './edit-customer-dialog.component';

async function waitFor(condition: () => boolean, timeoutMs = 2000): Promise<void> {
  const startedAt = Date.now();
  while (!condition()) {
    if (Date.now() - startedAt > timeoutMs) throw new Error('Timed out waiting for asynchronous customer detail state.');
    await new Promise(resolve => setTimeout(resolve, 0));
  }
}

describe('CustomerDetailComponent', () => {
  let http: HttpTestingController;
  let params: Subject<ReturnType<typeof convertToParamMap>>;
  let documentService: jasmine.SpyObj<CustomerDocumentService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let toast: jasmine.SpyObj<ToastService>;
  let dialog: jasmine.SpyObj<MatDialog>;
  let fixture: ReturnType<typeof TestBed.createComponent<CustomerDetailComponent>>;
  let component: CustomerDetailComponent;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    params = new Subject();
    documentService = jasmine.createSpyObj<CustomerDocumentService>('CustomerDocumentService', ['getDocuments', 'getDocumentFile']);
    documentService.getDocuments.and.returnValue(of([]));
    documentService.getDocumentFile.and.returnValue(of(new Blob(['document'])));
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    dialog = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);

    TestBed.configureTestingModule({
      imports: [CustomerDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: params.asObservable(), snapshot: { paramMap: convertToParamMap({ id: '12' }) } } },
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: CustomerDocumentService, useValue: documentService },
        { provide: MatSnackBar, useValue: snackBar },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialog }
      ]
    });
    TestBed.overrideComponent(CustomerDetailComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CustomerDetailComponent);
    component = fixture.componentInstance;
    (component as any).dialog = dialog;
  });

  afterEach(() => http.verify());

  function requestCustomer(customerId = 12): {
    customer: ReturnType<typeof http.expectOne>;
    loans: ReturnType<typeof http.expectOne>;
  } {
    params.next(convertToParamMap({ id: String(customerId) }));
    const customer = http.expectOne(`${rootUrl}/api/customers/${customerId}`);
    const loans = http.expectOne(req => req.url === `${rootUrl}/api/loans` && req.params.get('customerId') === String(customerId));
    return { customer, loans };
  }

  it('loads customer details, loan history and documents for a valid route ID', async () => {
    const docs: CustomerDocument[] = [{ id: 3, customerId: 12, documentType: 'ID_PROOF', documentPath: '/documents/id.png', originalFileName: 'id.png', uploadedAt: '2026-01-01' }];
    documentService.getDocuments.and.returnValue(of(docs));
    component.ngOnInit();
    const requests = requestCustomer();
    const customer = { customerId: 12, fullName: 'Asha Customer', mobileNumber: '9876543210' };
    requests.customer.flush(new Blob([JSON.stringify(customer)]));
    requests.loans.flush(new Blob([JSON.stringify([{ loanId: 50, loanNumber: 'LN-050' }])]));

    await waitFor(() => !component.isLoading && !component.isLoadingLoans);

    expect(component.customer).toEqual(jasmine.objectContaining(customer));
    expect(component.customerLoans).toEqual([{ loanId: 50, loanNumber: 'LN-050' }]);
    expect(component.documents).toEqual(docs);
    expect(component.error).toBeNull();
    expect(component.customerId).toBe(12);
  });

  it('rejects invalid route IDs without making customer or loan requests', () => {
    component.ngOnInit();
    params.next(convertToParamMap({ id: 'abc' }));

    expect(component.error).toBe('Invalid customer ID');
    expect(component.isLoading).toBeFalse();
    expect(component.customerId).toBeNull();
    http.expectNone(request => request.url.includes('/api/customers/'));
    http.expectNone(request => request.url === `${rootUrl}/api/loans`);
    expect(documentService.getDocuments).not.toHaveBeenCalled();
  });

  it('reports a customer API failure while still allowing related sections to load', () => {
    component.ngOnInit();
    const requests = requestCustomer();
    requests.customer.flush(new Blob(['failed']), { status: 404, statusText: 'Not Found' });
    requests.loans.flush(new Blob(['[]']));

    expect(component.error).toBe('Could not find the requested customer.');
    expect(component.customer).toBeNull();
    expect(component.isLoading).toBeFalse();
  });

  it('shows an empty-details message when the customer API returns no customer', async () => {
    component.ngOnInit();
    const requests = requestCustomer();
    requests.customer.flush(new Blob(['']));
    requests.loans.flush(new Blob(['[]']));
    await waitFor(() => !component.isLoading && !component.isLoadingLoans);

    expect(component.error).toBe('Failed to load customer details.');
    expect(component.customer).toBeNull();
  });

  it('handles loan-history failures without failing customer details', async () => {
    component.ngOnInit();
    const requests = requestCustomer();
    requests.customer.flush(new Blob([JSON.stringify({ customerId: 12, fullName: 'Asha' })]));
    requests.loans.flush(new Blob(['failed']), { status: 500, statusText: 'Server Error' });
    await waitFor(() => !component.isLoading);

    expect(component.customer).toEqual(jasmine.objectContaining({ customerId: 12 }));
    expect(component.isLoadingLoans).toBeFalse();
    expect(component.customerLoans).toEqual([]);
    expect(snackBar.open).toHaveBeenCalledWith('Unable to load this customer’s loan history.', 'Close', { duration: 3000 });
  });

  it('handles customer document loading failures', () => {
    documentService.getDocuments.and.returnValue(throwError(() => new Error('failed')));
    component.ngOnInit();
    const requests = requestCustomer();
    requests.customer.flush(new Blob([JSON.stringify({ customerId: 12 })]));
    requests.loans.flush(new Blob(['[]']));

    expect(component.isLoadingDocuments).toBeFalse();
    expect(snackBar.open).toHaveBeenCalledWith('Unable to load customer documents.', 'Close', { duration: 3000 });
  });

  it('does not request loans or documents without a selected customer', () => {
    component.loadCustomer();
    component.loadLoans();
    component.loadDocuments();
    expect(documentService.getDocuments).not.toHaveBeenCalled();
    http.expectNone(request => request.url.includes('/api/customers/'));
    http.expectNone(request => request.url === `${rootUrl}/api/loans`);
  });

  it('downloads a selected document and reports file-download failures', () => {
    const createUrl = spyOn(window.URL, 'createObjectURL').and.returnValue('blob:document');
    const click = spyOn(HTMLAnchorElement.prototype, 'click');
    component.customerId = 12;
    const doc = { id: 7, originalFileName: 'identity.pdf' } as never;

    component.downloadDocument(doc);

    expect(documentService.getDocumentFile).toHaveBeenCalledWith(12, 7);
    expect(createUrl).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();

    documentService.getDocumentFile.and.returnValue(throwError(() => new Error('failed')));
    component.downloadDocument(doc);
    expect(snackBar.open).toHaveBeenCalledWith('Failed to download document.', 'Close', { duration: 3000 });
  });

  it('downloads the customer ledger and prevents duplicate requests', () => {
    spyOn(window.URL, 'createObjectURL').and.returnValue('blob:ledger');
    spyOn(HTMLAnchorElement.prototype, 'click');
    component.customerId = 12;
    component.downloadLedgerStatement();
    component.downloadLedgerStatement();

    const request = http.expectOne(`${rootUrl}/api/ledger/customer/12`);
    expect(request.request.method).toBe('GET');
    request.flush(new Blob(['pdf']));
    expect(component.isLedgerLoading).toBeFalse();
  });

  it('reports empty ledger responses and ledger download errors', () => {
    component.customerId = 12;
    component.downloadLedgerStatement();
    http.expectOne(`${rootUrl}/api/ledger/customer/12`).flush(null);
    expect(snackBar.open).toHaveBeenCalledWith('The ledger report was empty.', 'Close', { duration: 3000 });

    component.downloadLedgerStatement();
    http.expectOne(`${rootUrl}/api/ledger/customer/12`).flush(new Blob(['failed']), {
      status: 500,
      statusText: 'Server Error'
    });
    expect(snackBar.open).toHaveBeenCalledWith('Unable to download the customer ledger.', 'Close', { duration: 3000 });
    expect(component.isLedgerLoading).toBeFalse();
  });

  it('does not open a loan dialog when no customer details are loaded', async () => {
    await component.openCreateLoan();
    expect(dialog.open).not.toHaveBeenCalled();
  });

  it('opens a loan dialog and reloads customer details after a successful close', async () => {
    component.customerId = 12;
    component.customer = { customerId: 12, fullName: 'Asha Customer' } as Customer;
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    await component.openCreateLoan();

    expect(dialog.open).toHaveBeenCalledWith(jasmine.any(Function), jasmine.objectContaining({
      width: '600px',
      disableClose: true,
      data: { customerId: 12 }
    }));
    const customerRequest = http.expectOne(`${rootUrl}/api/customers/12`);
    const loanRequest = http.expectOne(req => req.url === `${rootUrl}/api/loans` && req.params.get('customerId') === '12');
    customerRequest.flush(new Blob([JSON.stringify({ customerId: 12, fullName: 'Updated Asha' })]));
    loanRequest.flush(new Blob(['[]']));
    await waitFor(() => !component.isLoading && !component.isLoadingLoans);

    expect(component.customer?.fullName).toBe('Updated Asha');
  });

  it('opens the collection dialog for an active loan and reloads loans on close(true)', async () => {
    component.customerId = 12;
    component.customer = { customerId: 12, fullName: 'Asha Customer' } as Customer;
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    await component.openRecordCollection({ loanId: 50, loanNumber: 'LN-050', isClosed: false });

    expect(dialog.open).toHaveBeenCalled();
    http.expectOne(req => req.url === `${rootUrl}/api/loans` && req.params.get('customerId') === '12')
      .flush(new Blob([JSON.stringify([{ loanId: 50, loanNumber: 'LN-050', balanceAmount: 100 }])]));
    await waitFor(() => !component.isLoadingLoans);
    expect(component.customerLoans[0].balanceAmount).toBe(100);
  });

  it('computes aging status labels for customer loan cards', () => {
    expect(component.loanAgingStatus({ loanNumber: 'L1', isClosed: true }).label).toBe('Closed');
    expect(component.loanAgingStatus({ loanNumber: 'L2', isClosed: false, status: 1 }).label).toBe('Yellow');
    expect(component.loanAgingStatus({ loanNumber: 'L3', isClosed: false, status: 2 }).label).toBe('Red');
    expect(component.loanAgingStatus({ loanNumber: 'L4', isClosed: false, status: 0 }).label).toBe('Green');
    expect(component.loanAgingStatus({ loanNumber: 'L5', isClosed: false, daysElapsed: 160, tenureDays: 100 }).label).toBe('Red');
    expect(component.loanAgingStatus({ loanNumber: 'L6', isClosed: false, daysElapsed: 120, tenureDays: 100 }).label).toBe('Yellow');
  });

  it('supports drawer mode with valid and invalid entityId and opens loan detail in drawer', async () => {
    fixture.componentRef.setInput('inDrawer', true);
    fixture.componentRef.setInput('entityId', 0);
    fixture.detectChanges();
    expect(component.error).toBe('Invalid customer ID');
    expect(component.isLoading).toBeFalse();

    const openLoanSpy = spyOn((component as unknown as { entityDrawer: { openLoan: (id: number, push: boolean) => void } }).entityDrawer, 'openLoan');
    const event = { preventDefault: jasmine.createSpy('preventDefault') } as unknown as Event;
    component.openLoanDetail(88, event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(openLoanSpy).toHaveBeenCalledWith(88, true);

    fixture.componentRef.setInput('entityId', 22);
    fixture.detectChanges();
    const customerReq = http.expectOne(`${rootUrl}/api/customers/22`);
    const loansReq = http.expectOne(req => req.url === `${rootUrl}/api/loans` && req.params.get('customerId') === '22');
    customerReq.flush(new Blob([JSON.stringify({ customerId: 22, fullName: 'Drawer Customer' })]));
    loansReq.flush(new Blob(['[]']));
    await waitFor(() => !component.isLoading && !component.isLoadingLoans);
    expect(component.customer?.customerId).toBe(22);
  });

  it('does not reload the customer after the loan dialog is cancelled', async () => {
    component.customer = { customerId: 12, fullName: 'Asha Customer' } as Customer;
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(false));
    dialog.open.and.returnValue(dialogRef);

    await component.openCreateLoan();

    expect(dialog.open).toHaveBeenCalled();
    http.expectNone(`${rootUrl}/api/customers/12`);
    http.expectNone(req => req.url === `${rootUrl}/api/loans`);
  });

  it('ignores document download and ledger actions without a customer identifier', () => {
    component.downloadDocument({ id: 1, originalFileName: 'identity.png' } as CustomerDocument);
    component.downloadLedgerStatement();

    expect(documentService.getDocumentFile).not.toHaveBeenCalled();
    http.expectNone(req => req.url.includes('/api/ledger/customer/'));
    expect(component.isLedgerLoading).toBeFalse();
  });

  it('opens EditCustomerDialogComponent, refreshes customer detail, and shows toast on success', async () => {
    component.customerId = 12;
    component.customer = { customerId: 12, fullName: 'Asha Customer', mobileNumber: '9876543210' };
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(true));
    dialog.open.and.returnValue(dialogRef);

    component.openEditCustomer();

    expect(dialog.open).toHaveBeenCalledWith(EditCustomerDialogComponent, jasmine.objectContaining({
      width: '680px',
      disableClose: true,
      data: { customer: component.customer }
    }));
    expect(toast.success).toHaveBeenCalledWith('Customer updated');
    http.expectOne(`${rootUrl}/api/customers/12`).flush(new Blob([JSON.stringify({ customerId: 12, fullName: 'Asha Updated' })]));
    http.expectOne(req => req.url === `${rootUrl}/api/loans` && req.params.get('customerId') === '12').flush(new Blob(['[]']));
    await waitFor(() => !component.isLoading && !component.isLoadingLoans);
    expect(component.customer?.fullName).toBe('Asha Updated');
  });

  it('does not open edit customer dialog without a loaded customerId or reload on cancel', () => {
    component.openEditCustomer();
    expect(dialog.open).not.toHaveBeenCalled();

    component.customer = { customerId: 12, fullName: 'Asha Customer', mobileNumber: '9876543210' };
    const dialogRef = jasmine.createSpyObj('DialogRef', ['afterClosed']);
    dialogRef.afterClosed.and.returnValue(of(undefined));
    dialog.open.and.returnValue(dialogRef);

    component.openEditCustomer();
    expect(toast.success).not.toHaveBeenCalled();
    http.expectNone(`${rootUrl}/api/customers/12`);
  });
});
