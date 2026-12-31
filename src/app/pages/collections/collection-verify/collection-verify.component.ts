import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  inject
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerInputEvent, MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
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
import { FeatureFlagsService } from '../../../core/services/feature-flags.service';
import { STAFF_ROLES } from '../../../core/constants/roles';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { CompanyBrandingService } from '../../../core/services/company-branding.service';
import { ToastService } from '../../../core/services/toast.service';
import { TableColumnDef, TableLayoutService } from '../../../core/services/table-layout.service';
import { TableLayoutController } from '../../../shared/utils/table-layout-controller';
import { VtableColHeaderDirective } from '../../../shared/directives/vtable-col-header.directive';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';
import { SkeletonTableComponent } from '../../../shared/components/skeleton';
import { VtableColSettingsMenuComponent } from '../../../shared/components/vtable-col-settings-menu.component';

const COLLECTION_VERIFY_COLUMNS: readonly TableColumnDef[] = [
  { key: 'actions', defaultWidth: 52, hideable: false },
  { key: 'index', defaultWidth: 48, fixed: true },
  { key: 'customerName', label: 'Customer', defaultWidth: 220, minWidth: 130 },
  { key: 'loanNumber', label: 'Loan No.', defaultWidth: 130, minWidth: 90 },
  { key: 'amount', label: 'Amount', defaultWidth: 135, minWidth: 95 },
  { key: 'paymentMode', label: 'Payment Mode', defaultWidth: 125, minWidth: 90 },
  { key: 'status', label: 'Status', defaultWidth: 125, minWidth: 90 }
];
import { RejectCollectionDialogComponent } from './reject-collection-dialog.component';
import {
  ReverseCollectionDialogComponent,
  ReverseCollectionDialogData
} from './reverse-collection-dialog.component';
import {
  EditCollectionAmountDialogComponent,
  EditCollectionAmountDialogData,
  EditCollectionAmountDialogResult
} from './edit-collection-amount-dialog.component';
import {
  CollectionReceiptDialogComponent,
  CollectionReceiptDialogData
} from '../../../shared/components/collection-receipt-dialog/collection-receipt-dialog.component';

const REVERSE_COLLECTION_ROLES: readonly string[] = [
  STAFF_ROLES.SuperAdmin,
  STAFF_ROLES.Owner,
  STAFF_ROLES.Manager,
  STAFF_ROLES.LegacyAdmin
];

export interface CollectionVerifyRow {
  collection: Collection;
  trackKey: number | string;
  collectionId: number | undefined;
  customerId: number | null;
  customerIdText: string;
  customerName: string;
  customerNameLower: string;
  collectionCode: string;
  collectionCodeLower: string;
  loanId: number | null;
  loanIdText: string;
  loanNumber: string;
  loanNumberLower: string;
  amountPaid: number;
  paymentMode: number;
  paymentModeLabel: string;
  paymentModeIcon: string;
  isUpi: boolean;
  status: number;
  statusLabel: string;
  statusPillClass: string;
  isPending: boolean;
  isVerified: boolean;
  isApproved: boolean;
  isRejected: boolean;
  canEditAmount: boolean;
  canReverse: boolean;
  isEdited: boolean;
  isSaving: boolean;
  isActionPending: boolean;
}

@Component({
  selector: 'app-collection-verify',
  standalone: true,
  imports: [
    CommonModule,
    ScrollingModule,
    PageBreadcrumbComponent,
    VtableColSettingsMenuComponent,
    MatAutocompleteModule,
    MatButtonModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatIconModule,
    MatMenuModule,
    MatDialogModule,
    SkeletonTableComponent,
    VtableColHeaderDirective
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
  private readonly route = inject(ActivatedRoute);
  readonly featureFlags = inject(FeatureFlagsService);
  private readonly dialog = inject(MatDialog);
  readonly entityDrawer = inject(EntityDrawerService);
  private readonly brandingService = inject(CompanyBrandingService);
  readonly colLayout = new TableLayoutController(
    'collection-verify',
    COLLECTION_VERIFY_COLUMNS,
    inject(TableLayoutService)
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.colLayout.destroy());
  }

  openLoanDrawer(loanId: number, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    event?.preventDefault();
    this.entityDrawer.openLoan(loanId);
  }

  openCustomerDrawer(customerId: number, event?: MouseEvent): void {
    if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1)) return;
    event?.preventDefault();
    this.entityDrawer.openCustomer(customerId);
  }

  @ViewChild(CdkVirtualScrollViewport) viewport?: CdkVirtualScrollViewport;

  readonly rowHeight = 38;
  readonly paymentModeOptions: readonly string[] = ['Any', 'Cash', 'UPI', 'Bank', 'Other'];
  readonly statusOptions: readonly string[] = ['Any', 'Pending', 'Verified', 'Approved', 'Rejected'];

  allCollections: Collection[] = [];
  filteredRows: CollectionVerifyRow[] = [];

  isLoading = true;
  hasError = false;
  errorMessage: string | null = null;

  customerFilter = '';
  loanFilter = '';
  paymentModeFilter = 'all';
  statusFilter = 'all';

  physicalCashCount: number | null = null;
  selectedDate = this.toLocalDateString(new Date());
  selectedDateValue: Date = this.parseLocalDate(this.selectedDate);
  branchIdOverride: number | null = null;

  totalAmount = 0;
  pendingCount = 0;
  verifiedCount = 0;
  rejectedCount = 0;

  private loadSequence = 0;
  private readonly editedCollectionIds = new Set<number>();
  private readonly pendingActionIds = new Set<number>();
  private readonly savingAmountIds = new Set<number>();

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const rawBranch = Number(params.get('branchId'));
        this.branchIdOverride = Number.isInteger(rawBranch) && rawBranch > 0 ? rawBranch : null;

        const rawDate = params.get('date')?.trim();
        if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
          this.selectedDate = rawDate;
          this.selectedDateValue = this.parseLocalDate(rawDate);
        }

        this.loadCollections();
      });
  }

  openReceiptDialog(row: CollectionVerifyRow): void {
    const data: CollectionReceiptDialogData = {
      receiptNumber: row.collectionCode || `REC-${row.collectionId ?? 0}`,
      customerName: row.customerName,
      loanNumber: row.loanNumber,
      amountPaid: row.amountPaid,
      paymentMode: row.paymentModeLabel,
      collectionDate: this.selectedDate,
      collectorName: row.collection.collector?.fullName || row.collection.collectorId || 'Staff'
    };

    this.dialog.open<CollectionReceiptDialogComponent, CollectionReceiptDialogData>(
      CollectionReceiptDialogComponent,
      { width: '400px', maxWidth: '95vw', data }
    );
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
    return `${year}-${month}-${day}`;
  }

  private parseLocalDate(value: string): Date {
    const [year, month, day] = value.split('-').map(Number);
    if (!year || !month || !day) {
      return new Date();
    }
    return new Date(year, month - 1, day);
  }

  onVerificationMatDateChange(event: MatDatepickerInputEvent<Date>): void {
    const picked = event.value;
    if (!picked || Number.isNaN(picked.getTime())) {
      return;
    }
    this.onVerificationDateChange(this.toLocalDateString(picked));
  }

  onVerificationDateInput(event: Event): void {
    this.onVerificationDateChange((event.target as HTMLInputElement).value);
  }

  onVerificationDateChange(value: string): void {
    if (!value || value === this.selectedDate) {
      return;
    }

    this.selectedDate = value;
    this.selectedDateValue = this.parseLocalDate(value);
    this.physicalCashCount = null;
    this.viewport?.scrollToIndex(0);
    this.loadCollections();
  }

  onPhysicalCashInput(event: Event): void {
    this.onPhysicalCashCount((event.target as HTMLInputElement).value);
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
    this.pendingCount = 0;
    this.verifiedCount = 0;
    this.rejectedCount = 0;
    this.allCollections = [];
    this.filteredRows = [];
    this.hasError = false;
    this.errorMessage = null;
    this.cdr.markForCheck();

    const branchId = this.branchIdOverride ?? this.authService.currentUser()?.branchId ?? undefined;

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

          this.updateSummaryMetrics();
          this.isLoading = false;
          this.hasError = false;
          this.errorMessage = null;
          this.applyFilters(true);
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
    this.pendingCount = 0;
    this.verifiedCount = 0;
    this.rejectedCount = 0;
    this.allCollections = [];
    this.filteredRows = [];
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

  get canReverseCollections(): boolean {
    return this.authService.hasAnyRole(REVERSE_COLLECTION_ROLES);
  }

  private buildRow(collection: Collection, index: number): CollectionVerifyRow {
    const id = collection.collectionId;
    const customerId = collection.customerId ?? null;
    const loanId = collection.loanId ?? null;
    const loanNumber = this.getLoanNumber(collection);
    const customerName = collection.customer?.fullName
      || (customerId !== null ? `Customer #${customerId}` : 'Customer unavailable');
    const collectionCode = collection.collectionCode ?? '';
    const paymentMode = Number(collection.paymentMode);
    const status = Number(collection.verificationStatus);
    const amountPaid = Number(collection.amountPaid ?? 0);
    const entryType = (collection as Collection & { entryType?: string | number }).entryType;
    const isPositivePayment = amountPaid > 0
      && (entryType === undefined || entryType === null || entryType === 0 || String(entryType).toLowerCase() === 'payment');
    const isSaving = id !== undefined && this.savingAmountIds.has(id);
    const isActionPending = id !== undefined && (this.pendingActionIds.has(id) || isSaving);

    return {
      collection,
      trackKey: id ?? (collectionCode || `row-${index}`),
      collectionId: id,
      customerId,
      customerIdText: customerId !== null ? String(customerId) : '',
      customerName,
      customerNameLower: customerName.toLowerCase(),
      collectionCode,
      collectionCodeLower: collectionCode.toLowerCase(),
      loanId,
      loanIdText: loanId !== null ? String(loanId) : '',
      loanNumber,
      loanNumberLower: loanNumber.toLowerCase(),
      amountPaid,
      paymentMode,
      paymentModeLabel: this.getPaymentModeName(collection.paymentMode),
      paymentModeIcon: this.getPaymentModeIcon(collection.paymentMode),
      isUpi: paymentMode === 1,
      status,
      statusLabel: this.getStatusName(collection.verificationStatus),
      statusPillClass: this.getStatusPillClass(collection.verificationStatus),
      isPending: status === 0,
      isVerified: status === 1,
      isApproved: status === 2,
      isRejected: status === 3,
      canEditAmount: this.canEditAmount(status),
      canReverse: status === 2 && isPositivePayment && this.canReverseCollections,
      isEdited: this.isAmountEdited(collection),
      isSaving,
      isActionPending
    };
  }

  applyFilters(resetScroll = true): void {
    const customerQuery = this.customerFilter.trim().toLowerCase();
    const loanQuery = this.loanFilter.trim().toLowerCase();

    const rows: CollectionVerifyRow[] = [];
    for (let i = 0; i < this.allCollections.length; i++) {
      const collection = this.allCollections[i];
      const row = this.buildRow(collection, i);

      const customerMatches = !customerQuery
        || row.customerNameLower.includes(customerQuery)
        || row.collectionCodeLower.includes(customerQuery)
        || row.customerIdText.includes(customerQuery);
      const loanMatches = !loanQuery
        || row.loanNumberLower.includes(loanQuery)
        || row.loanIdText.includes(loanQuery);
      const paymentMatches = this.paymentModeFilter === 'all'
        || row.paymentMode === Number(this.paymentModeFilter);
      const statusMatches = this.statusFilter === 'all'
        || row.status === Number(this.statusFilter);

      if (customerMatches && loanMatches && paymentMatches && statusMatches) {
        rows.push(row);
      }
    }

    this.filteredRows = rows;
    if (resetScroll) {
      this.viewport?.scrollToIndex(0);
    }
    this.cdr.markForCheck();
  }

  onCustomerFilterInput(event: Event): void {
    this.onCustomerFilterChange((event.target as HTMLInputElement).value);
  }

  onCustomerFilterChange(value: string): void {
    this.customerFilter = value;
    this.applyFilters();
  }

  onLoanFilterInput(event: Event): void {
    this.onLoanFilterChange((event.target as HTMLInputElement).value);
  }

  onLoanFilterChange(value: string): void {
    this.loanFilter = value;
    this.applyFilters();
  }

  onPaymentModeAutocompleteInput(event: Event): void {
    this.onPaymentModeAutocomplete((event.target as HTMLInputElement).value);
  }

  onPaymentModeOptionSelected(event: MatAutocompleteSelectedEvent): void {
    this.onPaymentModeAutocomplete(String(event.option.value ?? ''));
  }

  onPaymentModeAutocomplete(label: string): void {
    const map: Record<string, string> = {
      any: 'all',
      cash: '0',
      upi: '1',
      bank: '2',
      other: '3'
    };
    const key = label.trim().toLowerCase();
    this.onPaymentModeFilterChange(!key ? 'all' : (map[key] ?? 'all'));
  }

  onPaymentModeFilterChange(value: string): void {
    this.paymentModeFilter = value;
    this.applyFilters();
  }

  onStatusAutocompleteInput(event: Event): void {
    this.onStatusAutocomplete((event.target as HTMLInputElement).value);
  }

  onStatusOptionSelected(event: MatAutocompleteSelectedEvent): void {
    this.onStatusAutocomplete(String(event.option.value ?? ''));
  }

  onStatusAutocomplete(label: string): void {
    const map: Record<string, string> = {
      any: 'all',
      pending: '0',
      verified: '1',
      approved: '2',
      rejected: '3'
    };
    const key = label.trim().toLowerCase();
    this.onStatusFilterChange(!key ? 'all' : (map[key] ?? 'all'));
  }

  onStatusFilterChange(value: string): void {
    this.statusFilter = value;
    this.applyFilters();
  }

  trackByRow(_index: number, row: CollectionVerifyRow): number | string {
    return row.trackKey;
  }

  getLoanNumber(collection: Collection): string {
    return collection.loan?.loanNumber
      || (collection.loanId ? this.brandingService.formatLoanNumber(collection.loanId) : '—');
  }

  getPaymentModeName(paymentMode: number | undefined): string {
    switch (Number(paymentMode)) {
      case 0: return 'Cash';
      case 1: return 'UPI';
      case 2: return 'Bank';
      case 3: return 'Other';
      default: return 'Unknown';
    }
  }

  getPaymentModeIcon(paymentMode: number | undefined): string {
    switch (Number(paymentMode)) {
      case 0: return 'payments';
      case 1: return 'phone_android';
      case 2: return 'account_balance';
      case 3: return 'more_horiz';
      default: return 'help_outline';
    }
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

  getStatusPillClass(status: number | undefined): string {
    switch (Number(status)) {
      case 0: return 'status-pill status-pill--pending status-pill--dot';
      case 1: return 'status-pill status-pill--info status-pill--dot';
      case 2: return 'status-pill status-pill--success status-pill--dot';
      case 3: return 'status-pill status-pill--rejected status-pill--dot';
      default: return 'status-pill status-pill--neutral';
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

  openEditAmountDialog(row: CollectionVerifyRow): void {
    const id = row.collectionId;
    if (id === undefined || this.isActionPending(id) || !this.canEditAmount(row.status)) {
      return;
    }

    const data: EditCollectionAmountDialogData = {
      collectionId: id,
      customerName: row.customerName,
      loanNumber: row.loanNumber,
      currentAmount: row.amountPaid
    };

    const dialogRef = this.dialog.open<
      EditCollectionAmountDialogComponent,
      EditCollectionAmountDialogData,
      EditCollectionAmountDialogResult
    >(EditCollectionAmountDialogComponent, {
      width: '460px',
      data,
      disableClose: true
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (!result) {
          return;
        }
        this.submitAmountUpdate(row.collection, result.amount, result.reason);
      });
  }

  private submitAmountUpdate(collection: Collection, amount: number, rawReason: string): void {
    const id = collection.collectionId;
    const reason = rawReason.trim();
    if (
      id === undefined
      || !reason
      || !Number.isFinite(amount)
      || amount <= 0
      || this.savingAmountIds.has(id)
      || this.pendingActionIds.has(id)
    ) {
      return;
    }

    const previousAmount = Number(collection.amountPaid ?? 0);
    if (Math.round(amount * 100) === Math.round(previousAmount * 100)) {
      return;
    }

    this.savingAmountIds.add(id);
    this.applyFilters(false);

    const adjustmentRemark = `Adjustment: ${reason} (amount changed from ${previousAmount.toFixed(2)} to ${amount.toFixed(2)})`;
    const updatedRemarks = collection.remarks
      ? `${collection.remarks} | ${adjustmentRemark}`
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
        this.applyFilters(false);
      })
    ).subscribe({
      next: () => {
        const updatedCollection: Collection = {
          ...collection,
          amountPaid: amount,
          remarks: updatedRemarks
        };
        this.allCollections = this.allCollections.map(item =>
          item.collectionId === id ? updatedCollection : item
        );
        this.editedCollectionIds.add(id);
        this.updateSummaryMetrics();
        this.toast.success('Collection amount updated');
      },
      error: () => {
        this.toast.error('Unable to update amount. Please try again.');
      }
    });
  }

  private updateSummaryMetrics(): void {
    let cashTotal = 0;
    let pending = 0;
    let verified = 0;
    let rejected = 0;

    for (const collection of this.allCollections) {
      const status = Number(collection.verificationStatus);
      if (status === 0) pending++;
      else if (status === 1) verified++;
      else if (status === 3) rejected++;

      // Physical cash reconciliation compares cash collections only.
      // UPI/bank/other entries and rejected collections are excluded.
      if (Number(collection.paymentMode) === 0 && status !== 3) {
        cashTotal += Number(collection.amountPaid ?? 0);
      }
    }

    this.totalAmount = Math.round(cashTotal * 100) / 100;
    this.pendingCount = pending;
    this.verifiedCount = verified;
    this.rejectedCount = rejected;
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
    this.applyFilters(false);

    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.pendingActionIds.delete(id);
        this.applyFilters(false);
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

  reverseCollection(row: CollectionVerifyRow): void {
    const id = row.collectionId;
    if (id === undefined || this.isActionPending(id) || !row.canReverse) {
      return;
    }

    const data: ReverseCollectionDialogData = {
      collectionId: id,
      collectionCode: row.collectionCode || undefined,
      customerName: row.customerName,
      loanNumber: row.loanNumber,
      amountPaid: row.amountPaid
    };

    const dialogRef = this.dialog.open<
      ReverseCollectionDialogComponent,
      ReverseCollectionDialogData,
      boolean
    >(ReverseCollectionDialogComponent, {
      width: '500px',
      disableClose: true,
      data
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(reversed => {
        if (reversed === true) {
          this.toast.success('Collection reversed with immutable ledger entry');
          this.loadCollections();
        }
      });
  }
}
