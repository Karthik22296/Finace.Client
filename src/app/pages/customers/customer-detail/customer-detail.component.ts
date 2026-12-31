import { Component, OnInit, effect, inject, input, untracked, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabsModule } from '@angular/material/tabs';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { customerGetById } from '../../../../api/fn/customer/customer-get-by-id';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { ledgerGetByCustomer } from '../../../../api/fn/ledger/ledger-get-by-customer';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Customer } from '../../../../api/models/customer';
import { Loan } from '../../../../api/models/loan';
import { CustomerDocumentService, CustomerDocument } from '../../../core/services/customer-document.service';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { ToastService } from '../../../core/services/toast.service';
import { MatSnackBar } from '@angular/material/snack-bar';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { downloadBlob } from '../../../shared/utils/download.util';
import { CustomerCodePipe, PhoneFormatPipe } from '../../../shared/pipes';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';
import {
  SkeletonDetailComponent,
  SkeletonListComponent,
  SkeletonTableComponent
} from '../../../shared/components/skeleton';
import {
  EditCustomerDialogComponent,
  EditCustomerDialogData,
  EditCustomerDialogResult,
  EditableCustomer
} from './edit-customer-dialog.component';

type LoanCardView = Loan & { daysElapsed?: number; tenureDays?: number };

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
    PhoneFormatPipe,
    SkeletonDetailComponent,
    SkeletonListComponent,
    SkeletonTableComponent
  ],
  templateUrl: './customer-detail.component.html',
  styleUrl: './customer-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CustomerDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly dialog = inject(MatDialog);
  private readonly documentService = inject(CustomerDocumentService);
  private readonly entityDrawer = inject(EntityDrawerService);
  private readonly toast = inject(ToastService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly entityId = input<number | null>(null);
  readonly inDrawer = input(false);

  customerId: number | null = null;
  customer: EditableCustomer | null = null;
  documents: CustomerDocument[] = [];
  customerLoans: LoanCardView[] = [];
  isLoadingLoans = false;
  isLoading = true;
  isLoadingDocuments = false;
  isLedgerLoading = false;
  error: string | null = null;

  private loadSeq = 0;
  private isDestroyed = false;
  private customerSub?: Subscription;
  private loansSub?: Subscription;
  private docsSub?: Subscription;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.cancelPendingLoads();
    });

    effect(() => {
      if (!this.inDrawer()) return;
      const id = this.entityId();
      untracked(() => {
        if (id && Number.isInteger(id) && id > 0) {
          this.resetAndLoad(id);
        } else {
          this.cancelPendingLoads();
          this.customer = null;
          this.customerLoans = [];
          this.documents = [];
          this.error = 'Invalid customer ID';
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });
    });
  }

  private cancelPendingLoads(): void {
    this.customerSub?.unsubscribe();
    this.loansSub?.unsubscribe();
    this.docsSub?.unsubscribe();
    this.customerSub = undefined;
    this.loansSub = undefined;
    this.docsSub = undefined;
  }

  ngOnInit(): void {
    if (this.inDrawer()) return;
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const parsedId = Number(params.get('id'));
      if (Number.isInteger(parsedId) && parsedId > 0) {
        this.resetAndLoad(parsedId);
      } else {
        this.error = 'Invalid customer ID';
        this.isLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  private resetAndLoad(id: number): void {
    this.customerId = id;
    this.customer = null;
    this.customerLoans = [];
    this.documents = [];
    this.error = null;
    this.loadCustomer();
  }

  openLoanDetail(loanId: number, event?: Event): void {
    if (!this.inDrawer()) return;
    event?.preventDefault();
    this.entityDrawer.openLoan(loanId, true);
  }

  loadCustomer(): void {
    if (!this.customerId) return;

    this.cancelPendingLoads();
    const seq = ++this.loadSeq;
    this.isLoading = true;
    this.error = null;
    this.customerSub = customerGetById(this.http, this.config.rootUrl, { id: this.customerId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async (response) => {
          const parsed = await parseBlobJson<Customer | null>(response.body, null);
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.customer = parsed;
          this.error = this.customer ? null : 'Failed to load customer details.';
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.error = 'Could not find the requested customer.';
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });

    this.loadDocuments(seq);
    this.loadLoans(seq);
  }

  loadLoans(seq = this.loadSeq): void {
    if (!this.customerId) return;
    this.loansSub?.unsubscribe();
    this.isLoadingLoans = true;
    this.loansSub = loanGetAll(this.http, this.config.rootUrl, { customerId: this.customerId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const parsed = await parseBlobJson<LoanCardView[]>(response.body, []);
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.customerLoans = Array.isArray(parsed) ? parsed : [];
          this.isLoadingLoans = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.customerLoans = [];
          this.isLoadingLoans = false;
          this.snackBar.open('Unable to load this customer’s loan history.', 'Close', { duration: 3000 });
          this.cdr.markForCheck();
        }
      });
  }

  loadDocuments(seq = this.loadSeq): void {
    if (!this.customerId) return;
    this.docsSub?.unsubscribe();
    this.isLoadingDocuments = true;
    this.docsSub = this.documentService.getDocuments(this.customerId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (docs) => {
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.documents = Array.isArray(docs) ? docs : [];
          this.isLoadingDocuments = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.isLoadingDocuments = false;
          this.snackBar.open('Unable to load customer documents.', 'Close', { duration: 3000 });
          this.cdr.markForCheck();
        }
      });
  }

  loanAgingStatus(loan: LoanCardView): { label: string; cssClass: string } {
    if (loan.isClosed) return { label: 'Closed', cssClass: 'status-pill--closed' };
    const raw = loan.status as unknown;
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
    if (normalized === 2 || normalized === 'red' || normalized === 'npa') {
      return { label: 'Red', cssClass: 'status-pill--red' };
    }
    if (normalized === 1 || normalized === 'yellow' || normalized === 'overdue') {
      return { label: 'Yellow', cssClass: 'status-pill--yellow' };
    }
    if (typeof loan.daysElapsed === 'number' && typeof loan.tenureDays === 'number' && loan.tenureDays > 0) {
      if (loan.daysElapsed > loan.tenureDays * 1.5) return { label: 'Red', cssClass: 'status-pill--red' };
      if (loan.daysElapsed > loan.tenureDays) return { label: 'Yellow', cssClass: 'status-pill--yellow' };
    }
    return { label: 'Green', cssClass: 'status-pill--green' };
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

  openEditCustomer(): void {
    if (!this.customer?.customerId) return;
    const dialogRef = this.dialog.open<
      EditCustomerDialogComponent,
      EditCustomerDialogData,
      EditCustomerDialogResult
    >(EditCustomerDialogComponent, {
      width: '680px',
      maxWidth: '96vw',
      disableClose: true,
      data: { customer: this.customer }
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (!result) return;
        this.toast.success('Customer updated');
        this.loadCustomer();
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

  async openRecordCollection(loan: LoanCardView): Promise<void> {
    if (loan.isClosed) return;
    const { CollectionCreateComponent } = await import('../../collections/collection-create/collection-create.component');
    const dialogRef = this.dialog.open(CollectionCreateComponent, {
      width: '520px',
      disableClose: true,
      data: {
        ...loan,
        customer: loan.customer ?? this.customer
      }
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result === true) this.loadLoans();
    });
  }
}
