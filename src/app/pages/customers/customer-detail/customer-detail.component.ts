import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import { goBack as navigateBack } from '../../../shared/utils/navigation.util';
import { HttpClient } from '@angular/common/http';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabsModule } from '@angular/material/tabs';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { customerGetById } from '../../../../api/fn/customer/customer-get-by-id';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { ledgerGetByCustomer } from '../../../../api/fn/ledger/ledger-get-by-customer';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Customer } from '../../../../api/models/customer';
import { Loan } from '../../../../api/models/loan';
import { CustomerDocumentService, CustomerDocument } from '../../../core/services/customer-document.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { downloadBlob } from '../../../shared/utils/download.util';
import { CustomerCodePipe, PhoneFormatPipe } from '../../../shared/pipes';

import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';

@Component({
  selector: 'app-customer-detail',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    CommonModule,
    RouterModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatTabsModule,
    MatDialogModule,
    CustomerCodePipe,
    PhoneFormatPipe
  ],
  templateUrl: './customer-detail.component.html',
  styleUrl: './customer-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CustomerDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private http = inject(HttpClient);
  private config = inject(ApiConfiguration);
  private location = inject(Location);
  private dialog = inject(MatDialog);
  private router = inject(Router);
  private documentService = inject(CustomerDocumentService);
  private snackBar = inject(MatSnackBar);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  customerId: number | null = null;
  customer: Customer | null = null;
  documents: CustomerDocument[] = [];
  customerLoans: Loan[] = [];
  isLoadingLoans = false;
  isLoading = true;
  isLoadingDocuments = false;
  isLedgerLoading = false;
  error: string | null = null;

  goBack(): void {
    navigateBack(this.location, this.router, '/customers');
  }

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const parsedId = Number(params.get('id'));
      if (Number.isInteger(parsedId) && parsedId > 0) {
        this.customerId = parsedId;
        this.customer = null;
        this.customerLoans = [];
        this.documents = [];
        this.error = null;
        this.loadCustomer();
      } else {
        this.error = 'Invalid customer ID';
        this.isLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  loadCustomer(): void {
    if (!this.customerId) return;

    this.isLoading = true;
    this.error = null;
    customerGetById(this.http, this.config.rootUrl, { id: this.customerId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async (response) => {
          this.customer = await parseBlobJson<Customer | null>(response.body, null);
          this.error = this.customer ? null : 'Failed to load customer details.';
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.error = 'Could not find the requested customer.';
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });

    this.loadDocuments();
    this.loadLoans();
  }

  loadLoans(): void {
    if (!this.customerId) return;
    this.isLoadingLoans = true;
    loanGetAll(this.http, this.config.rootUrl, { customerId: this.customerId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          this.customerLoans = await parseBlobJson<Loan[]>(response.body, []);
          this.isLoadingLoans = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.customerLoans = [];
          this.isLoadingLoans = false;
          this.snackBar.open('Unable to load this customer’s loan history.', 'Close', { duration: 3000 });
          this.cdr.markForCheck();
        }
      });
  }

  loadDocuments(): void {
    if (!this.customerId) return;
    this.isLoadingDocuments = true;
    this.documentService.getDocuments(this.customerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (docs) => {
          this.documents = docs;
          this.isLoadingDocuments = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.isLoadingDocuments = false;
          this.snackBar.open('Unable to load customer documents.', 'Close', { duration: 3000 });
          this.cdr.markForCheck();
        }
      });
  }

  downloadDocument(doc: CustomerDocument): void {
    if (!this.customerId) return;
    this.documentService.getDocumentFile(this.customerId, doc.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => downloadBlob(blob, doc.originalFileName),
        error: () => this.snackBar.open('Failed to download document.', 'Close', { duration: 3000 })
      });
  }

  downloadLedgerStatement(): void {
    if (!this.customerId || this.isLedgerLoading) return;
    this.isLedgerLoading = true;
    ledgerGetByCustomer(this.http, this.config.rootUrl, { customerId: this.customerId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob) => {
          if (blob.body) downloadBlob(blob.body, `Customer_Ledger_${this.customerId}.pdf`);
          else this.snackBar.open('The ledger report was empty.', 'Close', { duration: 3000 });
          this.isLedgerLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.snackBar.open('Unable to download the customer ledger.', 'Close', { duration: 3000 });
          this.isLedgerLoading = false;
          this.cdr.markForCheck();
        }
      });
  }

  async openCreateLoan(): Promise<void> {
    if (!this.customer) return;
    const { LoanCreateComponent } = await import('../../loans/loan-create/loan-create.component');
    const dialogRef = this.dialog.open(LoanCreateComponent, {
      width: '600px',
      disableClose: true,
      data: { customerId: this.customer.customerId }
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result === true) this.loadCustomer();
    });
  }
}
