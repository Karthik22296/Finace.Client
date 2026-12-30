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
import { RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { collectionGetAll } from '../../../../api/fn/collection/collection-get-all';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { EntityDrawerService } from '../../../core/services/entity-drawer.service';
import { Loan } from '../../../../api/models/loan';
import { Customer } from '../../../../api/models/customer';
import { Collection } from '../../../../api/models/collection';
import { AuthService } from '../../../core/services/auth.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';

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
}

@Component({
  selector: 'app-collection-route',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    CommonModule,
    RouterLink,
    ScrollingModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDialogModule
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
  private readonly authService = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  @ViewChild(CdkVirtualScrollViewport) viewport?: CdkVirtualScrollViewport;

  readonly rowHeight = 38;

  activeLoans: Loan[] = [];
  allRows: CollectionRouteRow[] = [];
  filteredRows: CollectionRouteRow[] = [];
  dailyTargetTotal = 0;

  loanFilter = '';
  customerFilter = '';

  isLoading = true;
  hasError = false;
  errorMessage = '';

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
    const loanNumber = loan.loanNumber || (loanId !== null ? `LN-${loanId}` : '—');
    const customerName = loan.customer?.fullName
      || (customerId !== null ? `Customer #${customerId}` : 'Customer unavailable');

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
      balance: Number(loan.balanceAmount ?? 0),
      dailyDue: Number(loan.dailyDueAmount ?? 0)
    };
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
    const loanTerm = this.loanFilter.trim().toLowerCase();
    const customerTerm = this.customerFilter.trim().toLowerCase();

    if (!loanTerm && !customerTerm) {
      this.filteredRows = this.allRows;
    } else {
      this.filteredRows = this.allRows.filter(row => {
        const matchesLoan = !loanTerm
          || row.loanNumberLower.includes(loanTerm)
          || row.loanIdText.includes(loanTerm);
        const matchesCustomer = !customerTerm
          || row.customerNameLower.includes(customerTerm)
          || row.customerIdText.includes(customerTerm);
        return matchesLoan && matchesCustomer;
      });
    }

    const total = this.filteredRows.reduce((sum, row) => sum + row.dailyDue, 0);
    this.dailyTargetTotal = Math.round(total * 100) / 100;
    this.viewport?.scrollToIndex(0);
    this.cdr.markForCheck();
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
