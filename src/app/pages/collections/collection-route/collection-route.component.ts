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
import { HttpClient } from '@angular/common/http';
import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, from, of } from 'rxjs';
import { catchError, map, mergeMap, toArray } from 'rxjs/operators';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { collectionGetAll } from '../../../../api/fn/collection/collection-get-all';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { CompanyBrandingService } from '../../../core/services/company-branding.service';
import { Loan } from '../../../../api/models/loan';
import { Customer } from '../../../../api/models/customer';
import { Collection } from '../../../../api/models/collection';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { TableColumnDef, TableLayoutService } from '../../../core/services/table-layout.service';
import { TableLayoutController } from '../../../shared/utils/table-layout-controller';
import { VtableColHeaderDirective } from '../../../shared/directives/vtable-col-header.directive';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';
import { SkeletonTableComponent } from '../../../shared/components/skeleton';

const COLLECTION_ROUTE_COLUMNS: readonly TableColumnDef[] = [
  { key: 'index', defaultWidth: 48, fixed: true },
  { key: 'loanNumber', label: 'Loan No.', defaultWidth: 130, minWidth: 90 },
  { key: 'customerName', label: 'Customer', defaultWidth: 220, minWidth: 130 },
  { key: 'balance', label: 'Balance', defaultWidth: 125, minWidth: 90 },
  { key: 'dailyDue', label: 'Daily Due', defaultWidth: 125, minWidth: 90 },
  { key: 'amountCollected', label: 'Amount Collected', defaultWidth: 165, minWidth: 130 },
  { key: 'status', label: 'Status', defaultWidth: 115, minWidth: 85 },
  { key: 'action', defaultWidth: 95, fixed: true }
];

export interface CollectionRouteRow {
  loan: Loan;
  trackKey: number | string;
  loanId: number | null;
  loanNumber: string;
  loanNumberLower: string;
  loanIdText: string;
  customerId: number | null;
  customerIdText: string;
  customerName: string;
  customerNameLower: string;
  principal: number;
  balance: number;
  dailyDue: number;
  collectedAmount: number;
  isInvalidAmount: boolean;
  statusLabel: 'Paid' | 'Partial' | 'Pending';
  statusPillClass: string;
}

@Component({
  selector: 'app-collection-route',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    CommonModule,
    ScrollingModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDialogModule,
    SkeletonTableComponent,
    VtableColHeaderDirective
  ],
  templateUrl: './collection-route.component.html',
  styleUrls: ['./collection-route.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionRouteComponent implements OnInit {
  private readonly http = inject(HttpClient);
  readonly entityDrawer = inject(EntityDrawerService);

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
  private readonly config = inject(ApiConfiguration);
  private readonly brandingService = inject(CompanyBrandingService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);
  readonly colLayout = new TableLayoutController(
    'collection-route',
    COLLECTION_ROUTE_COLUMNS,
    inject(TableLayoutService)
  );

  constructor() {
    this.destroyRef.onDestroy(() => this.colLayout.destroy());
  }

  @ViewChild(CdkVirtualScrollViewport) viewport?: CdkVirtualScrollViewport;

  readonly rowHeight = 40;

  activeLoans: Loan[] = [];
  allRows: CollectionRouteRow[] = [];
  filteredRows: CollectionRouteRow[] = [];
  dailyTargetTotal = 0;
  totalCollected = 0;
  pendingSaveCount = 0;
  hasInvalidAmounts = false;
  isSavingBatch = false;

  loanFilter = '';
  customerFilter = '';

  isLoading = true;
  hasError = false;
  errorMessage = '';

  private readonly collectedByLoanId = new Map<number, number>();

  ngOnInit(): void {
    this.loadActiveLoans();
  }

  private toLocalDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private buildRow(loan: Loan, index: number): CollectionRouteRow {
    const loanId = loan.loanId ?? null;
    const customerId = loan.customerId ?? null;
    const loanNumber = loan.loanNumber || (loanId !== null ? this.brandingService.formatLoanNumber(loanId) : '—');
    const customerName = loan.customer?.fullName
      || (customerId !== null ? `Customer #${customerId}` : 'Customer unavailable');

    const dailyDue = Number(loan.dailyDueAmount ?? 0);
    const balance = Number(loan.balanceAmount ?? 0);
    const collectedAmount = loanId !== null ? (this.collectedByLoanId.get(loanId) ?? 0) : 0;
    const status = this.deriveStatus(collectedAmount, dailyDue);
    const isInvalidAmount = collectedAmount < 0 || (balance > 0 && collectedAmount > balance);

    return {
      loan,
      trackKey: loanId ?? loan.loanNumber ?? `row-${index}`,
      loanId,
      loanNumber,
      loanNumberLower: loanNumber.toLowerCase(),
      loanIdText: loanId !== null ? String(loanId) : '',
      customerId,
      customerIdText: customerId !== null ? String(customerId) : '',
      customerName,
      customerNameLower: customerName.toLowerCase(),
      principal: Number(loan.loanAmount ?? 0),
      balance,
      dailyDue,
      collectedAmount,
      isInvalidAmount,
      statusLabel: status.label,
      statusPillClass: status.pillClass
    };
  }

  private deriveStatus(amount: number, dailyDue: number): { label: 'Paid' | 'Partial' | 'Pending'; pillClass: string } {
    if (amount > 0 && (dailyDue <= 0 || amount >= dailyDue)) {
      return { label: 'Paid', pillClass: 'status-pill status-pill--dot status-pill--green' };
    }
    if (amount > 0) {
      return { label: 'Partial', pillClass: 'status-pill status-pill--dot status-pill--info' };
    }
    return { label: 'Pending', pillClass: 'status-pill status-pill--dot status-pill--yellow' };
  }

  private updateRowAmount(row: CollectionRouteRow, nextAmount: number): CollectionRouteRow {
    const status = this.deriveStatus(nextAmount, row.dailyDue);
    const isInvalidAmount = nextAmount < 0 || (row.balance > 0 && nextAmount > row.balance);
    return {
      ...row,
      collectedAmount: nextAmount,
      isInvalidAmount,
      statusLabel: status.label,
      statusPillClass: status.pillClass
    };
  }

  onCollectedAmountInput(row: CollectionRouteRow, event: Event): void {
    const raw = (event.target as HTMLInputElement).value;
    const parsed = raw.trim() === '' ? 0 : Number(raw);
    this.setCollectedAmount(row.loanId, Number.isFinite(parsed) ? parsed : 0);
  }

  private recomputeSummary(): void {
    const total = this.filteredRows.reduce((sum, row) => sum + row.dailyDue, 0);
    const collected = this.filteredRows.reduce((sum, row) => sum + row.collectedAmount, 0);
    this.dailyTargetTotal = Math.round(total * 100) / 100;
    this.totalCollected = Math.round(collected * 100) / 100;
    this.pendingSaveCount = this.allRows.filter(
      row => row.loanId !== null && row.customerId !== null && row.collectedAmount > 0
    ).length;
    this.hasInvalidAmounts = this.allRows.some(row => row.isInvalidAmount);
    this.cdr.markForCheck();
  }

  private refreshFilteredRowsPreserveScroll(): void {
    const loanTerm = this.loanFilter.trim().toLowerCase();
    const customerTerm = this.customerFilter.trim().toLowerCase();
    this.filteredRows = !loanTerm && !customerTerm
      ? this.allRows
      : this.allRows.filter(row => {
          const matchesLoan = !loanTerm
            || row.loanNumberLower.includes(loanTerm)
            || row.loanIdText.includes(loanTerm);
          const matchesCustomer = !customerTerm
            || row.customerNameLower.includes(customerTerm)
            || row.customerIdText.includes(customerTerm);
          return matchesLoan && matchesCustomer;
        });
    this.recomputeSummary();
  }

  setCollectedAmount(loanId: number | null, amount: number): void {
    if (loanId === null) return;
    const normalized = Math.round(amount * 100) / 100;
    if (normalized === 0) {
      this.collectedByLoanId.delete(loanId);
    } else {
      this.collectedByLoanId.set(loanId, normalized);
    }
    this.allRows = this.allRows.map(row => (row.loanId === loanId ? this.updateRowAmount(row, normalized) : row));
    this.refreshFilteredRowsPreserveScroll();
  }

  fillAllDue(): void {
    for (const row of this.filteredRows) {
      if (row.loanId === null || row.customerId === null) continue;
      const fillAmount = row.balance > 0 ? Math.min(row.dailyDue, row.balance) : row.dailyDue;
      if (fillAmount > 0) {
        this.collectedByLoanId.set(row.loanId, Math.round(fillAmount * 100) / 100);
      }
    }
    this.allRows = this.allRows.map(row => {
      const next = row.loanId !== null ? (this.collectedByLoanId.get(row.loanId) ?? 0) : 0;
      return this.updateRowAmount(row, next);
    });
    this.refreshFilteredRowsPreserveScroll();
  }

  clearAllAmounts(): void {
    this.collectedByLoanId.clear();
    this.allRows = this.allRows.map(row => this.updateRowAmount(row, 0));
    this.refreshFilteredRowsPreserveScroll();
  }

  saveCollectedBatch(): void {
    if (this.isSavingBatch) return;
    if (this.hasInvalidAmounts) {
      this.toast.error('Please fix amounts below 0 or exceeding the outstanding balance.');
      return;
    }

    const entries = this.allRows.filter(row => row.loanId !== null && row.customerId !== null && row.collectedAmount > 0);
    if (entries.length === 0) {
      this.toast.error('Enter an amount for at least one loan before saving.');
      return;
    }

    this.isSavingBatch = true;
    this.cdr.markForCheck();
    const nowIso = new Date().toISOString();
    const stamp = Date.now();

    from(entries).pipe(
      mergeMap((row, idx) =>
        this.http.post(`${this.config.rootUrl}/api/collections`, {
          collectionCode: this.brandingService.formatCollectionCode(`${stamp}-${row.loanId}-${idx}`),
          loanId: row.loanId,
          customerId: row.customerId,
          amountPaid: row.collectedAmount,
          paymentMode: 'Cash',
          collectionDate: nowIso,
          remarks: null,
          entryType: 'Payment',
          missedVisitReason: null
        }).pipe(
          map(() => ({ loanId: row.loanId!, ok: true })),
          catchError(() => of({ loanId: row.loanId!, ok: false }))
        ),
        4
      ),
      toArray(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(results => {
      const saved = results.filter(r => r.ok);
      const failed = results.filter(r => !r.ok);
      for (const item of saved) {
        this.collectedByLoanId.delete(item.loanId);
      }
      this.isSavingBatch = false;
      if (saved.length > 0 && failed.length === 0) {
        this.toast.success(`Saved ${saved.length} collection${saved.length === 1 ? '' : 's'}.`);
        this.loadActiveLoans();
      } else if (saved.length > 0) {
        this.toast.error(`Saved ${saved.length}, failed ${failed.length}. Please retry failed rows.`);
        this.loadActiveLoans();
      } else {
        this.toast.error('Failed to save collections. Please try again.');
        this.cdr.markForCheck();
      }
    });
  }

  loadActiveLoans(): void {
    this.isLoading = true;
    this.hasError = false;
    this.errorMessage = '';
    this.cdr.markForCheck();

    const user = this.authService.currentUser();
    const collectionParams = {
      date: this.toLocalDateString(new Date()),
      branchId: user?.branchId ?? undefined
    };

    forkJoin({
      loans: loanGetAll(this.http, this.config.rootUrl, { isClosed: false }),
      collections: collectionGetAll(this.http, this.config.rootUrl, collectionParams),
      customers: customerGetAll(this.http, this.config.rootUrl, { branchId: user?.branchId ?? undefined })
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: async response => {
        try {
          const [loans, collections, customers] = await Promise.all([
            parseBlobJson<Loan[]>(response.loans.body, []),
            parseBlobJson<Collection[]>(response.collections.body, []),
            parseBlobJson<Customer[]>(response.customers.body, [])
          ]);
          const customersById = new Map(customers
            .filter(customer => customer.customerId !== undefined)
            .map(customer => [customer.customerId!, customer]));
          const branchCustomerIds = new Set(
            customers
              .map(customer => customer.customerId)
              .filter((id): id is number => id !== undefined)
          );
          const collectedLoanIds = new Set(
            collections
              .filter(collection => collection.verificationStatus !== 3)
              .map(collection => collection.loanId)
              .filter((id): id is number => id !== undefined)
          );
          this.activeLoans = loans
            .filter(loan => loan.isClosed === false && loan.loanId !== undefined
              && (user?.branchId == null || branchCustomerIds.has(loan.customerId ?? -1))
              && !collectedLoanIds.has(loan.loanId))
            .map(loan => ({
              ...loan,
              customer: loan.customer ?? customersById.get(loan.customerId ?? -1) ?? null
            }));
          this.allRows = this.activeLoans.map((loan, index) => this.buildRow(loan, index));
          this.isLoading = false;
          this.applyFilters();
        } catch (err) {
          console.error('Error processing today’s collection route', err);
          this.isLoading = false;
          this.hasError = true;
          this.errorMessage = 'Unable to process today’s collection route. Please retry.';
          this.activeLoans = [];
          this.allRows = [];
          this.filteredRows = [];
          this.dailyTargetTotal = 0;
          this.cdr.markForCheck();
        }
      },
      error: err => {
        console.error('Error loading today’s collection route', err);
        this.isLoading = false;
        this.hasError = true;
        this.errorMessage = 'Unable to load today’s collection route. Please retry.';
        this.activeLoans = [];
        this.allRows = [];
        this.filteredRows = [];
        this.dailyTargetTotal = 0;
        this.cdr.markForCheck();
      }
    });
  }

  onLoanFilterInput(event: Event): void {
    this.setLoanFilter((event.target as HTMLInputElement).value);
  }

  onCustomerFilterInput(event: Event): void {
    this.setCustomerFilter((event.target as HTMLInputElement).value);
  }

  setLoanFilter(value: string): void {
    this.loanFilter = value;
    this.applyFilters();
  }

  setCustomerFilter(value: string): void {
    this.customerFilter = value;
    this.applyFilters();
  }

  applyFilters(): void {
    this.refreshFilteredRowsPreserveScroll();
    this.viewport?.scrollToIndex(0);
  }

  trackByRow(_index: number, row: CollectionRouteRow): number | string {
    return row.trackKey;
  }

  async openCollectDialog(loan: Loan): Promise<void> {
    const { CollectionCreateComponent } = await import('../collection-create/collection-create.component');
    const dialogRef = this.dialog.open(CollectionCreateComponent, {
      width: '500px',
      data: loan,
      disableClose: true
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result === true) {
        this.loadActiveLoans();
      }
    });
  }
}
