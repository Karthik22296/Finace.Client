import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router } from '@angular/router';
import { goBack as navigateBack } from '../../../shared/utils/navigation.util';
import { HttpClient } from '@angular/common/http';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule } from '@angular/material/sort';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatMenuModule } from '@angular/material/menu';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { collectionGetAll } from '../../../../api/fn/collection/collection-get-all';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { collectionVerify } from '../../../../api/fn/collection/collection-verify';
import { collectionApprove } from '../../../../api/fn/collection/collection-approve';
import { collectionReject } from '../../../../api/fn/collection/collection-reject';
import { collectionUpdate } from '../../../../api/fn/collection/collection-update';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Collection } from '../../../../api/models/collection';
import { Customer } from '../../../../api/models/customer';
import { BaseTableComponent } from '../../../shared/components/base-table.component';
import { ToastService } from '../../../core/services/toast.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { AuthService } from '../../../core/services/auth.service';
import { RejectCollectionDialogComponent } from './reject-collection-dialog.component';
import { Observable, forkJoin } from 'rxjs';
import { finalize } from 'rxjs/operators';

@Component({
  selector: 'app-collection-verify',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatCheckboxModule,
    MatMenuModule,
    MatCardModule,
    MatDialogModule
  ],
  templateUrl: './collection-verify.component.html',
  styleUrls: ['./collection-verify.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionVerifyComponent extends BaseTableComponent<Collection> implements OnInit {
  private http = inject(HttpClient);
  private config = inject(ApiConfiguration);
  private toast = inject(ToastService);
  private location = inject(Location);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  private authService = inject(AuthService);
  private dialog = inject(MatDialog);
  private pendingActionIds = new Set<number>();
  editingAmountId: number | null = null;
  editingAmount = '';
  editingAmountReason = '';
  physicalCashCount: number | null = null;
  selectedDate = this.toLocalDateString(new Date());
  savingAmountIds = new Set<number>();

  goBack(): void {
    navigateBack(this.location, this.router, '/dashboard');
  }

  displayedColumns: string[] = ['collectionCode', 'date', 'customer', 'collector', 'paymentMode', 'amount', 'status', 'actions'];
  
  override filterValues = {
    collectionCode: '',
    customer: '',
    collector: '',
    status: ''
  };

  ngOnInit(): void {
    this.dataSource.filterPredicate = (data: Collection, filter: string) => {
      const searchTerms = JSON.parse(filter);
      const customerName = data.customer?.fullName || '';
      const collectorName = data.collector?.userName || data.collectorId || 'admin';
      const statusName = this.getStatusName(Number(data.verificationStatus));
      return (data.collectionCode || '').toLowerCase().includes(searchTerms.collectionCode)
          && customerName.toLowerCase().includes(searchTerms.customer)
          && collectorName.toLowerCase().includes(searchTerms.collector)
          && statusName.toLowerCase().includes(searchTerms.status);
    };
    
    this.dataSource.sortingDataAccessor = (item, property) => {
      switch(property) {
        case 'customer': return item.customer?.fullName?.toLowerCase() || '';
        case 'collector': return item.collector?.userName?.toLowerCase() || item.collectorId || 'admin';
        case 'paymentMode': return Number(item.paymentMode);
        case 'date': return item.collectionDate || '';
        case 'amount': return item.amountPaid || 0;
        case 'status': return item.verificationStatus || 0;
        default: return (item as unknown as Record<string, unknown>)[property] as string | number;
      }
    };
    this.loadCollections();
  }

  totalAmount = 0;

  override applyFilter(column: string, event: Event) {
    super.applyFilter(column, event);
    this.updateTotalAmount();
  }

  get filteredRecordCount(): number {
    return this.dataSource.filteredData.length;
  }

  canEditAmount(status?: number): boolean {
    return status === 0 || status === 1;
  }

  startAmountEdit(collection: Collection): void {
    if (collection.collectionId === undefined || this.isActionPending(collection.collectionId) || !this.canEditAmount(Number(collection.verificationStatus))) return;
    this.editingAmountId = collection.collectionId;
    this.editingAmount = String(collection.amountPaid ?? '');
    this.editingAmountReason = '';
    this.cdr.markForCheck();
  }

  cancelAmountEdit(): void {
    this.editingAmountId = null;
    this.editingAmount = '';
    this.editingAmountReason = '';
    this.cdr.markForCheck();
  }

  onAmountInput(event: Event): void {
    this.editingAmount = (event.target as HTMLInputElement).value;
  }

  onAmountReasonInput(event: Event): void {
    this.editingAmountReason = (event.target as HTMLInputElement).value;
  }

  saveAmount(collection: Collection): void {
    const id = collection.collectionId;
    const amount = Number(this.editingAmount);
    if (id === undefined || this.savingAmountIds.has(id) || this.pendingActionIds.has(id)) return;
    if (!Number.isFinite(amount) || amount <= 0 || !/^\d+(\.\d{1,2})?$/.test(this.editingAmount.trim())) {
      this.toast.error('Enter a valid amount greater than zero (up to 2 decimals).');
      return;
    }
    if (amount !== Number(collection.amountPaid ?? 0) && !this.editingAmountReason.trim()) {
      this.toast.error('Enter a reason when changing the agent-entered amount.');
      return;
    }
    this.savingAmountIds.add(id);
    this.cdr.markForCheck();
    const trimmedReason = this.editingAmountReason.trim();
    let updatedRemarks = collection.remarks || undefined;
    if (trimmedReason) {
      const adjustmentRemark = 'Adjustment: ' + trimmedReason;
      if (collection.remarks) {
        updatedRemarks = collection.remarks + ' | ' + adjustmentRemark;
      } else {
        updatedRemarks = adjustmentRemark;
      }
    }
    collectionUpdate(this.http, this.config.rootUrl, { id, body: { amountPaid: amount, remarks: updatedRemarks } })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        this.savingAmountIds.delete(id);
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: () => {
          collection.amountPaid = amount;
          collection.remarks = updatedRemarks;
          if (this.editingAmountId === id) this.cancelAmountEdit();
          this.updateTotalAmount();
          this.toast.success('Collection amount updated.');
          this.dataSource.data = [...this.dataSource.data];
          this.cdr.markForCheck();
        },
        error: () => this.toast.error('Unable to update amount. Please refresh and try again.')
      });
  }

  isAmountSaving(id?: number): boolean {
    return id !== undefined && this.savingAmountIds.has(id);
  }

  updateTotalAmount(): void {
    this.totalAmount = this.dataSource.filteredData
      .filter(row => Number(row.verificationStatus) !== 3 && Number(row.paymentMode) === 0)
      .reduce((sum, row) => sum + Number(row.amountPaid ?? 0), 0);
    this.totalAmount = Math.round(this.totalAmount * 100) / 100;
  }

  get verifiedTotal(): number {
    const total = this.dataSource.filteredData
      .filter(row => (Number(row.verificationStatus) === 1 || Number(row.verificationStatus) === 2) && Number(row.paymentMode) === 0)
      .reduce((sum, row) => sum + Number(row.amountPaid ?? 0), 0);
    return Math.round(total * 100) / 100;
  }

  get variance(): number | null {
    return this.physicalCashCount === null || !Number.isFinite(this.physicalCashCount)
      ? null
      : Math.round((this.physicalCashCount - this.totalAmount) * 100) / 100;
  }

  get unresolvedCount(): number {
    return this.dataSource.filteredData.filter(row => Number(row.verificationStatus) === 0).length;
  }

  private toLocalDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  onVerificationDateChange(value: string): void {
    if (!value || value === this.selectedDate) return;
    this.selectedDate = value;
    this.physicalCashCount = null;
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

  loadCollections() {
    this.startLoading();
    const branchId = this.authService.currentUser()?.branchId ?? undefined;
    forkJoin({
      collections: collectionGetAll(this.http, this.config.rootUrl, { date: this.selectedDate, branchId }),
      customers: customerGetAll(this.http, this.config.rootUrl, { branchId })
    }).pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async ({ collections, customers }) => {
          try {
          const [collectionRecords, customerRecords] = await Promise.all([
            parseBlobJson<Collection[]>(collections.body, []),
            parseBlobJson<Customer[]>(customers.body, [])
          ]);
          const customersById = new Map(customerRecords
            .filter(customer => customer.customerId !== undefined)
            .map(customer => [customer.customerId!, customer]));
          this.dataSource.data = collectionRecords.map(collection => ({
            ...collection,
            customer: collection.customer ?? customersById.get(collection.customerId ?? -1) ?? null
          }));
          this.updateTotalAmount();
          this.isLoading = false;
          this.clearError();
          this.cdr.markForCheck();
          } catch (err) {
            this.setError(err, 'Failed to process collection data. Please retry.');
            this.cdr.markForCheck();
          }
        },
        error: (err) => {
          this.setError(err, 'Failed to load collections for verification. Please verify your connection.');
          this.cdr.markForCheck();
        }
      });
  }

  isActionPending(id?: number): boolean {
    return id !== undefined && (this.pendingActionIds.has(id) || this.savingAmountIds.has(id));
  }

  private runCollectionAction(id: number, request: Observable<unknown>, successMessage: string, errorMessage: string): void {
    if (this.pendingActionIds.has(id) || this.savingAmountIds.has(id)) return;
    this.pendingActionIds.add(id);
    this.cdr.markForCheck();
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
      this.pendingActionIds.delete(id);
      this.cdr.markForCheck();
    })).subscribe({
      next: () => { this.toast.success(successMessage); this.loadCollections(); },
      error: () => this.toast.error(errorMessage)
    });
  }

  verifyCollection(id?: number): void {
    if (id === undefined) return;
    this.runCollectionAction(id, collectionVerify(this.http, this.config.rootUrl, { id, body: {} }), 'Collection verified', 'Failed to verify collection');
  }

  approveCollection(id?: number): void {
    if (id === undefined) return;
    this.runCollectionAction(id, collectionApprove(this.http, this.config.rootUrl, { id, body: {} }), 'Collection approved', 'Failed to approve collection');
  }

  rejectCollection(id?: number): void {
    if (id === undefined) return;
    const dialogRef = this.dialog.open(RejectCollectionDialogComponent, { width: '480px', disableClose: true });
    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(reason => {
      if (typeof reason === 'string' && reason.trim()) {
        this.runCollectionAction(id, collectionReject(this.http, this.config.rootUrl, { id, body: { reason: reason.trim() } }), 'Collection rejected', 'Failed to reject collection');
      }
    });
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

  getStatusName(status: number | undefined): string {
    switch (status) {
      case 0: return 'Pending';
      case 1: return 'Verified';
      case 2: return 'Approved';
      case 3: return 'Rejected';
      default: return 'Unknown';
    }
  }

  getStatusClass(status: number | undefined): string {
    switch (status) {
      case 0: return 'pending';
      case 1: return 'verified';
      case 2: return 'active';
      case 3: return 'inactive';
      default: return '';
    }
  }

  getTotalAmount() { return this.totalAmount; }
}

