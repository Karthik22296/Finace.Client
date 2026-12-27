import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTableModule } from '@angular/material/table';
import { Observable, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';

import { ApiConfiguration } from '../../../../api/api-configuration';
import { collectionApprove } from '../../../../api/fn/collection/collection-approve';
import { collectionGetAll } from '../../../../api/fn/collection/collection-get-all';
import { collectionReject } from '../../../../api/fn/collection/collection-reject';
import { collectionUpdate } from '../../../../api/fn/collection/collection-update';
import { collectionVerify } from '../../../../api/fn/collection/collection-verify';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { Collection } from '../../../../api/models/collection';
import { Customer } from '../../../../api/models/customer';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { RejectCollectionDialogComponent } from './reject-collection-dialog.component';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';

@Component({
  selector: 'app-collection-verify',
  standalone: true,
  imports: [
    CommonModule,
    PageBreadcrumbComponent,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatCardModule,
    MatDialogModule,
    MatProgressSpinnerModule
  ],
  templateUrl: './collection-verify.component.html',
  styleUrls: ['./collection-verify.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionVerifyComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly authService = inject(AuthService);
  private readonly dialog = inject(MatDialog);

  @ViewChild('tableScroll') tableScroll?: ElementRef<HTMLDivElement>;
  @ViewChild('amountEditInput') amountEditInput?: ElementRef<HTMLInputElement>;

  readonly displayedColumns = ['index', 'customer', 'loan', 'amount', 'paymentMode', 'status', 'actions'];
  readonly initialLoadSize = 50;
  readonly loadMoreSize = 50;

  allCollections: Collection[] = [];
  filteredCollections: Collection[] = [];
  visibleCollections: Collection[] = [];
  visibleCount = this.initialLoadSize;
  hasMoreRecords = false;

  isLoading = true;
  hasError = false;
  errorMessage: string | null = null;

  customerFilter = '';
  loanFilter = '';
  paymentModeFilter = 'all';
  statusFilter = 'all';

  editingAmountId: number | null = null;
  editingAmount = '';
  editingAmountReason = '';
  amountEditError = '';
  blockedAmountEditId: number | null = null;
  blockedAmountEditMessage = '';
  physicalCashCount: number | null = null;
  selectedDate = this.toLocalDateString(new Date());

  totalAmount = 0;
  private loadSequence = 0;
  private readonly editedCollectionIds = new Set<number>();
  private readonly pendingActionIds = new Set<number>();
  private readonly savingAmountIds = new Set<number>();

  ngOnInit(): void {
    this.loadCollections();
  }

  get difference(): number | null {
    if (this.physicalCashCount === null || !Number.isFinite(this.physicalCashCount)) {
      return null;
    }
    return Math.round((this.physicalCashCount - this.totalAmount) * 100) / 100;
  }

  get isPhysicalCashEntered(): boolean {
    return this.physicalCashCount !== null && Number.isFinite(this.physicalCashCount);
  }

  private toLocalDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }

  onVerificationDateChange(value: string): void {
    if (!value || value === this.selectedDate) {
      return;
    }

    this.selectedDate = value;
    this.physicalCashCount = null;
    this.cancelAmountEdit();
    this.loadCollections();
  }

  onPhysicalCashCount(value: string): void {
    const trimmed = value.trim();
    const parsed = trimmed === '' ? null : Number(trimmed);

    this.physicalCashCount = parsed !== null && Number.isFinite(parsed) && parsed >= 0
      ? Math.round(parsed * 100) / 100
      : null;
    this.cdr.markForCheck();
  }

  loadCollections(): void {
    const requestSequence = ++this.loadSequence;
    this.isLoading = true;
    this.totalAmount = 0;
    this.allCollections = [];
    this.filteredCollections = [];
    this.visibleCollections = [];
    this.hasMoreRecords = false;
    this.hasError = false;
    this.errorMessage = null;
    this.cdr.markForCheck();

    const branchId = this.authService.currentUser()?.branchId ?? undefined;

    forkJoin({
      collections: collectionGetAll(this.http, this.config.rootUrl, {
        date: this.selectedDate,
        branchId
      }),
      customers: customerGetAll(this.http, this.config.rootUrl, { branchId })
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: async ({ collections, customers }) => {
        try {
          const [collectionRecords, customerRecords] = await Promise.all([
            parseBlobJson<Collection[]>(collections.body, []),
            parseBlobJson<Customer[]>(customers.body, [])
          ]);

          if (requestSequence !== this.loadSequence) {
            return;
          }

          const customersById = new Map(
            customerRecords
              .filter(customer => customer.customerId !== undefined)
              .map(customer => [customer.customerId!, customer])
          );

          this.allCollections = collectionRecords.map(collection => ({
            ...collection,
            customer: collection.customer
              ?? customersById.get(collection.customerId ?? -1)
              ?? null
          }));

          this.updateTotalAmount();
          this.isLoading = false;
          this.hasError = false;
          this.errorMessage = null;
          this.applyFilters();
        } catch (error) {
          if (requestSequence !== this.loadSequence) {
            return;
          }
          this.setError(error, 'Failed to process collection data. Please retry.');
        }
      },
      error: error => {
        if (requestSequence !== this.loadSequence) {
          return;
        }
        this.setError(error, 'Failed to load collections for verification. Please verify your connection.');
      }
    });
  }

  private setError(error: unknown, fallback: string): void {
    this.isLoading = false;
    this.totalAmount = 0;
    this.allCollections = [];
    this.filteredCollections = [];
    this.visibleCollections = [];
    this.hasMoreRecords = false;
    this.hasError = true;

    const serverMessage = (error as { error?: { message?: string } })?.error?.message;
    this.errorMessage = typeof serverMessage === 'string' && serverMessage
      ? serverMessage
      : fallback;
    this.cdr.markForCheck();
  }

  retryLoad(): void {
    this.loadCollections();
  }

  applyFilters(): void {
    const customerQuery = this.customerFilter.trim().toLowerCase();
    const loanQuery = this.loanFilter.trim().toLowerCase();

    this.filteredCollections = this.allCollections.filter(collection => {
      const customerName = collection.customer?.fullName ?? '';
      const collectionCode = collection.collectionCode ?? '';
      const loanNumber = this.getLoanNumber(collection);
      const customerMatches = !customerQuery
        || customerName.toLowerCase().includes(customerQuery)
        || collectionCode.toLowerCase().includes(customerQuery)
        || String(collection.customerId ?? '').includes(customerQuery);
      const loanMatches = !loanQuery
        || loanNumber.toLowerCase().includes(loanQuery)
        || String(collection.loanId ?? '').includes(loanQuery);
      const paymentMatches = this.paymentModeFilter === 'all'
        || Number(collection.paymentMode) === Number(this.paymentModeFilter);
      const statusMatches = this.statusFilter === 'all'
        || Number(collection.verificationStatus) === Number(this.statusFilter);

      return customerMatches && loanMatches && paymentMatches && statusMatches;
    });

    this.visibleCount = this.initialLoadSize;
    this.refreshVisibleCollections(true);
  }

  onCustomerFilterChange(value: string): void {
    this.customerFilter = value;
    this.applyFilters();
  }

  onLoanFilterChange(value: string): void {
    this.loanFilter = value;
    this.applyFilters();
  }

  onPaymentModeFilterChange(value: string): void {
    this.paymentModeFilter = value;
    this.applyFilters();
  }

  onStatusFilterChange(value: string): void {
    this.statusFilter = value;
    this.applyFilters();
  }

  onTableScroll(event: Event): void {
    if (!this.hasMoreRecords) {
      return;
    }

    const element = event.target as HTMLDivElement;
    const distanceToBottom = element.scrollHeight - element.scrollTop - element.clientHeight;

    if (distanceToBottom <= 240) {
      this.visibleCount = Math.min(
        this.visibleCount + this.loadMoreSize,
        this.filteredCollections.length
      );
      this.refreshVisibleCollections(false);
    }
  }

  private refreshVisibleCollections(scrollToTop: boolean): void {
    this.visibleCollections = this.filteredCollections.slice(0, this.visibleCount);
    this.hasMoreRecords = this.visibleCollections.length < this.filteredCollections.length;

    if (scrollToTop) {
      this.tableScroll?.nativeElement.scrollTo({ top: 0 });
    }

    this.cdr.markForCheck();
  }

  getLoanNumber(collection: Collection): string {
    return collection.loan?.loanNumber
      || (collection.loanId ? 'LN-' + collection.loanId : '—');
  }

  getPaymentModeName(paymentMode: number | undefined): string {
    switch (Number(paymentMode)) {
      case 0: return 'Cash';
      case 1: return 'UPI';
      case 2: return 'Bank Transfer';
      case 3: return 'Cheque';
      default: return 'Unknown';
    }
  }

  isUpiPayment(paymentMode: number | undefined): boolean {
    return Number(paymentMode) === 1;
  }

  getPaymentModeIcon(paymentMode: number | undefined): string {
    switch (Number(paymentMode)) {
      case 0: return 'payments';
      case 1: return 'phone_android';
      default: return 'account_balance';
    }
  }

  isPendingStatus(status: number | undefined): boolean {
    return Number(status) === 0;
  }

  isVerifiedStatus(status: number | undefined): boolean {
    return Number(status) === 1;
  }

  isRejectedStatus(status: number | undefined): boolean {
    return Number(status) === 3;
  }

  getStatusIcon(status: number | undefined): string {
    if (this.isPendingStatus(status)) return 'schedule';
    if (this.isRejectedStatus(status)) return 'cancel';
    return 'check_circle';
  }

  getStatusName(status: number | undefined): string {
    switch (Number(status)) {
      case 0: return 'Pending';
      case 1: return 'Verified';
      case 2: return 'Approved';
      case 3: return 'Rejected';
      default: return 'Unknown';
    }
  }

  getStatusClass(status: number | undefined): string {
    switch (Number(status)) {
      case 0: return 'pending';
      case 1: return 'verified';
      case 2: return 'approved';
      case 3: return 'rejected';
      default: return '';
    }
  }

  canEditAmount(status?: number): boolean {
    const normalizedStatus = Number(status);
    return normalizedStatus === 0 || normalizedStatus === 1;
  }

  isAmountEdited(collection: Collection): boolean {
    const id = collection.collectionId;
    return (id !== undefined && this.editedCollectionIds.has(id))
      || (collection.remarks ?? '').toLowerCase().includes('adjustment:');
  }

  startAmountEdit(collection: Collection): void {
    const id = collection.collectionId;
    if (id === undefined || this.isActionPending(id) || !this.canEditAmount(Number(collection.verificationStatus))) {
      return;
    }

    // Do not replace another row's active edit session. Its amount/reason may
    // still be invalid or unsaved after the editor loses focus.
    if (this.editingAmountId !== null && this.editingAmountId !== id) {
      this.blockedAmountEditId = id;
      this.blockedAmountEditMessage = 'Finish or cancel the current amount edit before editing this row.';
      this.cdr.markForCheck();
      return;
    }

    this.blockedAmountEditId = null;
    this.blockedAmountEditMessage = '';
    this.editingAmountId = id;
    this.editingAmount = String(collection.amountPaid ?? '');
    this.editingAmountReason = '';
    this.amountEditError = '';
    this.cdr.detectChanges();
    setTimeout(() => this.amountEditInput?.nativeElement.select(), 0);
  }

  cancelAmountEdit(): void {
    this.blockedAmountEditId = null;
    this.blockedAmountEditMessage = '';
    this.editingAmountId = null;
    this.editingAmount = '';
    this.editingAmountReason = '';
    this.amountEditError = '';
    this.cdr.markForCheck();
  }

  onAmountInput(value: string): void {
    this.editingAmount = value;
    this.amountEditError = '';
    this.cdr.markForCheck();
  }

  onAmountReasonInput(value: string): void {
    this.editingAmountReason = value;
    this.amountEditError = '';
  }

  hasAmountChanged(collection: Collection): boolean {
    const amount = Number(this.editingAmount);
    return this.editingAmount.trim() !== ''
      && Number.isFinite(amount)
      && Math.round(amount * 100) !== Math.round(Number(collection.amountPaid ?? 0) * 100);
  }

  onAmountEditorFocusOut(event: FocusEvent, collection: Collection): void {
    if (this.editingAmountId !== collection.collectionId) {
      return;
    }

    const editor = event.currentTarget as HTMLElement;
    const nextTarget = event.relatedTarget as Node | null;

    if (nextTarget && editor.contains(nextTarget)) {
      return;
    }

    const id = collection.collectionId;
    if (id === undefined || this.savingAmountIds.has(id)) {
      return;
    }

    if (!this.hasAmountChanged(collection)) {
      if (/^\d+(\.\d{1,2})?$/.test(this.editingAmount.trim())
        && Number(this.editingAmount) > 0) {
        this.cancelAmountEdit();
        return;
      }
      this.amountEditError = 'Enter a valid amount before leaving this field.';
      this.cdr.markForCheck();
      return;
    }

    this.saveAmount(collection);
  }

  onAmountKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelAmountEdit();
      return;
    }

    if (event.key === 'Enter') {
      event.preventDefault();
      (event.target as HTMLInputElement).blur();
    }
  }

  saveAmount(collection: Collection): void {
    const id = collection.collectionId;
    const amountText = this.editingAmount.trim();
    const amount = Number(amountText);

    if (id === undefined || this.savingAmountIds.has(id) || this.pendingActionIds.has(id)) {
      return;
    }

    if (!Number.isFinite(amount) || amount <= 0 || !/^\d+(\.\d{1,2})?$/.test(amountText)) {
      this.amountEditError = 'Enter a valid amount greater than zero.';
      this.cdr.markForCheck();
      return;
    }

    const previousAmount = Number(collection.amountPaid ?? 0);
    if (Math.round(amount * 100) === Math.round(previousAmount * 100)) {
      this.cancelAmountEdit();
      return;
    }

    const reason = this.editingAmountReason.trim();
    if (!reason) {
      this.amountEditError = 'Add a reason for this adjustment to save.';
      this.cdr.markForCheck();
      return;
    }

    this.savingAmountIds.add(id);
    this.amountEditError = '';
    this.cdr.markForCheck();

    const adjustmentRemark = 'Adjustment: ' + reason
      + ' (amount changed from ' + previousAmount.toFixed(2)
      + ' to ' + amount.toFixed(2) + ')';
    const updatedRemarks = collection.remarks
      ? collection.remarks + ' | ' + adjustmentRemark
      : adjustmentRemark;

    collectionUpdate(this.http, this.config.rootUrl, {
      id,
      body: {
        amountPaid: amount,
        remarks: updatedRemarks
      }
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.savingAmountIds.delete(id);
        this.cdr.markForCheck();
      })
    ).subscribe({
      next: () => {
        collection.amountPaid = amount;
        collection.remarks = updatedRemarks;
        this.editedCollectionIds.add(id);
        if (this.editingAmountId === id) {
          this.cancelAmountEdit();
        }
        this.updateTotalAmount();
        this.visibleCollections = [...this.visibleCollections];
      },
      error: () => {
        if (this.editingAmountId === id) {
          this.amountEditError = 'Could not save. Your entered value is still here; try leaving the cell again.';
          this.cdr.markForCheck();
        }
        this.toast.error('Unable to update amount. Please try again.');
      }
    });
  }

  private updateTotalAmount(): void {
    // Physical cash reconciliation compares cash collections only.
    // UPI/bank/cheque entries and rejected collections are excluded.
    const total = this.allCollections
      .filter(collection => Number(collection.paymentMode) === 0
        && Number(collection.verificationStatus) !== 3)
      .reduce((sum, collection) => sum + Number(collection.amountPaid ?? 0), 0);

    this.totalAmount = Math.round(total * 100) / 100;
  }

  isAmountSaving(id?: number): boolean {
    return id !== undefined && this.savingAmountIds.has(id);
  }

  isActionPending(id?: number): boolean {
    return id !== undefined && (this.pendingActionIds.has(id) || this.savingAmountIds.has(id));
  }

  private runCollectionAction(
    id: number,
    request: Observable<unknown>,
    successMessage: string,
    errorMessage: string
  ): void {
    if (this.pendingActionIds.has(id) || this.savingAmountIds.has(id)) {
      return;
    }

    this.pendingActionIds.add(id);
    this.cdr.markForCheck();

    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.pendingActionIds.delete(id);
        this.cdr.markForCheck();
      })
    ).subscribe({
      next: () => {
        this.toast.success(successMessage);
        this.loadCollections();
      },
      error: () => this.toast.error(errorMessage)
    });
  }

  verifyCollection(id?: number): void {
    if (id === undefined) {
      return;
    }
    this.runCollectionAction(
      id,
      collectionVerify(this.http, this.config.rootUrl, { id, body: {} }),
      'Collection verified',
      'Failed to verify collection'
    );
  }

  approveCollection(id?: number): void {
    if (id === undefined) {
      return;
    }
    this.runCollectionAction(
      id,
      collectionApprove(this.http, this.config.rootUrl, { id, body: {} }),
      'Collection approved',
      'Failed to approve collection'
    );
  }

  rejectCollection(id?: number): void {
    if (id === undefined) {
      return;
    }

    const dialogRef = this.dialog.open(RejectCollectionDialogComponent, {
      width: '480px',
      disableClose: true
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(reason => {
        if (typeof reason === 'string' && reason.trim()) {
          this.runCollectionAction(
            id,
            collectionReject(this.http, this.config.rootUrl, { id, body: { reason: reason.trim() } }),
            'Collection rejected',
            'Failed to reject collection'
          );
        }
      });
  }
}
