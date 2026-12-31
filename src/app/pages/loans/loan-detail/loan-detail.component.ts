import { Component, OnInit, effect, inject, input, untracked, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { loanGetById } from '../../../../api/fn/loan/loan-get-by-id';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Loan } from '../../../../api/models/loan';
import { PaymentMode } from '../../../../api/models/payment-mode';
import { VerificationStatus } from '../../../../api/models/verification-status';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';
import { SkeletonDetailComponent } from '../../../shared/components/skeleton';
import {
  EditLoanDialogComponent,
  EditLoanDialogData,
  EditLoanDialogResult
} from './edit-loan-dialog.component';

export type LoanDetailView = Loan & {
  customerName?: string;
  daysElapsed?: number;
  tenureDays?: number;
  interestMode?: string;
  interestRate?: number;
  principalAmount?: number;
  disbursedAmount?: number;
  interestAmount?: number;
  processingFeeAmount?: number;
  totalPayable?: number;
};

interface StatusMeta {
  label: string;
  cssClass: string;
}

@Component({
  selector: 'app-loan-detail',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    CommonModule,
    RouterModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    SkeletonDetailComponent
  ],
  templateUrl: './loan-detail.component.html',
  styleUrl: './loan-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly dialog = inject(MatDialog);
  private readonly entityDrawer = inject(EntityDrawerService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly entityId = input<number | null>(null);
  readonly inDrawer = input(false);

  loan: LoanDetailView | null = null;
  customerDisplayName = 'N/A';
  isLoading = true;
  error = '';

  private loadSeq = 0;
  private isDestroyed = false;
  private loanSub?: Subscription;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.isDestroyed = true;
      this.loanSub?.unsubscribe();
    });

    effect(() => {
      if (!this.inDrawer()) return;
      const id = this.entityId();
      untracked(() => {
        if (id && Number.isInteger(id) && id > 0) {
          this.loan = null;
          this.loadLoan(id);
        } else {
          this.loanSub?.unsubscribe();
          this.loan = null;
          this.error = 'Invalid loan ID.';
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });
    });
  }

  ngOnInit(): void {
    if (this.inDrawer()) return;
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const id = Number(params.get('id'));
      if (!Number.isInteger(id) || id <= 0) {
        this.loan = null;
        this.error = 'Invalid loan ID.';
        this.isLoading = false;
        this.cdr.markForCheck();
        return;
      }
      this.loan = null;
      this.loadLoan(id);
    });
  }

  openCustomerDetail(customerId: number, event?: Event): void {
    if (!this.inDrawer()) return;
    event?.preventDefault();
    this.entityDrawer.openCustomer(customerId, true);
  }

  loadLoan(id = Number(this.route.snapshot.paramMap.get('id'))): void {
    if (!Number.isInteger(id) || id <= 0) return;
    this.loanSub?.unsubscribe();
    const seq = ++this.loadSeq;
    this.isLoading = true;
    this.error = '';
    this.loanSub = loanGetById(this.http, this.config.rootUrl, { id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const parsed = await parseBlobJson<LoanDetailView | null>(response.body, null);
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.loan = parsed;
          this.customerDisplayName =
            this.loan?.customer?.fullName ||
            this.loan?.customerName ||
            'N/A';
          if (!this.loan) this.error = 'Loan details were not returned by the server.';
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          if (this.isDestroyed || seq !== this.loadSeq) return;
          this.error = 'Unable to load this loan. Please try again.';
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });
  }

  get daysElapsed(): number {
    if (!this.loan) return 0;
    if (typeof this.loan.daysElapsed === 'number') return Math.max(0, this.loan.daysElapsed);
    if (!this.loan.startDate) return 0;
    const start = new Date(this.loan.startDate).getTime();
    if (Number.isNaN(start)) return 0;
    return Math.max(0, Math.floor((Date.now() - start) / 86_400_000));
  }

  get tenureDays(): number {
    if (!this.loan) return 0;
    if (typeof this.loan.tenureDays === 'number' && this.loan.tenureDays > 0) return this.loan.tenureDays;
    if (this.loan.startDate && this.loan.expectedEndDate) {
      const start = new Date(this.loan.startDate).getTime();
      const end = new Date(this.loan.expectedEndDate).getTime();
      if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
        return Math.round((end - start) / 86_400_000);
      }
    }
    return 0;
  }

  get tenureProgressPct(): number {
    if (this.tenureDays <= 0) return 0;
    return Math.min(100, Math.round((this.daysElapsed / this.tenureDays) * 100));
  }

  get collectedPct(): number {
    const base = this.loan?.totalPayable ?? this.loan?.loanAmount ?? 0;
    if (base <= 0) return 0;
    return Math.min(100, Math.round(((this.loan?.totalCollected ?? 0) / base) * 100));
  }

  get agingStatus(): StatusMeta {
    if (!this.loan || this.loan.isClosed) {
      return { label: 'Closed', cssClass: 'status-pill--closed' };
    }
    const raw = this.loan.status as unknown;
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
    if (normalized === 2 || normalized === 'red' || normalized === 'npa') {
      return { label: 'Red', cssClass: 'status-pill--red' };
    }
    if (normalized === 1 || normalized === 'yellow' || normalized === 'overdue') {
      return { label: 'Yellow', cssClass: 'status-pill--yellow' };
    }
    if (this.tenureDays > 0 && this.daysElapsed > this.tenureDays * 1.5) {
      return { label: 'Red', cssClass: 'status-pill--red' };
    }
    if (this.tenureDays > 0 && this.daysElapsed > this.tenureDays) {
      return { label: 'Yellow', cssClass: 'status-pill--yellow' };
    }
    return { label: 'Green', cssClass: 'status-pill--green' };
  }

  get interestModeLabel(): string {
    const mode = this.loan?.interestMode;
    if (mode === 'UpfrontDeduction') return 'Upfront Deduction';
    if (mode === 'AddOn') return 'Add-on Interest';
    return mode || '—';
  }

  paymentModeLabel(mode: PaymentMode | string | undefined): string {
    switch (typeof mode === 'string' ? mode.toLowerCase() : mode) {
      case 0:
      case 'cash': return 'Cash';
      case 1:
      case 'upi': return 'UPI';
      case 2:
      case 'bank':
      case 'banktransfer': return 'Bank';
      case 3:
      case 'cheque':
      case 'other': return 'Other';
      default: return '—';
    }
  }

  verificationStatusMeta(status: VerificationStatus | string | undefined): StatusMeta {
    switch (typeof status === 'string' ? status.toLowerCase() : status) {
      case 2:
      case 'approved': return { label: 'Approved', cssClass: 'status-pill--success' };
      case 1:
      case 'verified': return { label: 'Verified', cssClass: 'status-pill--info' };
      case 3:
      case 'rejected': return { label: 'Rejected', cssClass: 'status-pill--rejected' };
      default: return { label: 'Pending', cssClass: 'status-pill--pending' };
    }
  }

  openEditLoan(): void {
    if (!this.loan?.loanId) return;
    const loanId = this.loan.loanId;
    const dialogRef = this.dialog.open<
      EditLoanDialogComponent,
      EditLoanDialogData,
      EditLoanDialogResult
    >(EditLoanDialogComponent, {
      width: '460px',
      disableClose: true,
      data: {
        loan: this.loan,
        customerName: this.customerDisplayName !== 'N/A' ? this.customerDisplayName : undefined
      }
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (!result) return;
        this.toast.success('Loan updated');
        this.loadLoan(loanId);
      });
  }

  async openRecordCollection(): Promise<void> {
    if (!this.loan || this.loan.isClosed) return;
    const { CollectionCreateComponent } = await import('../../collections/collection-create/collection-create.component');
    const dialogData: LoanDetailView = {
      ...this.loan,
      customer: this.loan.customer ?? ({ fullName: this.customerDisplayName } as Loan['customer'])
    };
    const dialogRef = this.dialog.open(CollectionCreateComponent, {
      width: '520px',
      disableClose: true,
      data: dialogData
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (result === true && this.loan?.loanId) {
          this.loadLoan(this.loan.loanId);
        }
      });
  }
}
