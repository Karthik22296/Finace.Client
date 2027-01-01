import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import { CompanyBrandingService } from '../../../core/services/company-branding.service';
import {
  CollectionReceiptDialogComponent,
  CollectionReceiptDialogData
} from './collection-receipt-dialog.component';

describe('CollectionReceiptDialogComponent', () => {
  let component: CollectionReceiptDialogComponent;

  const data: CollectionReceiptDialogData = {
    receiptNumber: 'COL-101',
    customerName: 'Asha Kumar',
    loanNumber: 'LN-001',
    amountPaid: 500,
    paymentMode: 'Cash',
    collectionDate: '2026-12-31',
    collectorName: 'Arun Kumar'
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CollectionReceiptDialogComponent],
      providers: [{ provide: MAT_DIALOG_DATA, useValue: data }]
    }).compileComponents();

    const branding = TestBed.inject(CompanyBrandingService);
    branding.saveBranding({ companyName: 'Karpagam Finance', tagline: 'Trusted', logoDataUrl: null });

    const fixture = TestBed.createComponent(CollectionReceiptDialogComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.inject(CompanyBrandingService).resetBranding();
  });

  it('builds an encoded WhatsApp share link with receipt details and company branding', () => {
    const url = component.whatsAppShareUrl();
    expect(url.startsWith('https://wa.me/?text=')).toBeTrue();
    const decoded = decodeURIComponent(url.replace('https://wa.me/?text=', ''));
    expect(decoded).toContain('Karpagam Finance');
    expect(decoded).toContain('COL-101');
    expect(decoded).toContain('Asha Kumar');
    expect(decoded).toContain('LN-001');
    expect(decoded).toContain('500.00');
  });

  it('triggers globalThis.print when printing receipt', () => {
    const printSpy = spyOn(globalThis, 'print');
    component.printReceipt();
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('uses safe default branding when company name and tagline are blank', () => {
    const branding = TestBed.inject(CompanyBrandingService);
    branding.saveBranding({ companyName: '   ', tagline: '   ', logoDataUrl: null });
    expect(component.brandLogo()).toBeNull();
    expect(component.brandName()).toBe('Daily Finance');
    expect(component.brandTagline()).toBe('Payment Receipt');
  });
});
