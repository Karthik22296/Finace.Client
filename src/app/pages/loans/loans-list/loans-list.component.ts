import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import { goBack as navigateBack } from '../../../shared/utils/navigation.util';
import { HttpClient } from '@angular/common/http';
import { MatTableModule } from '@angular/material/table';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatSortModule } from '@angular/material/sort';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatMenuModule } from '@angular/material/menu';
import { MatCardModule } from '@angular/material/card';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Loan } from '../../../../api/models/loan';
import { Customer } from '../../../../api/models/customer';
import { BaseTableComponent } from '../../../shared/components/base-table.component';
import { parseBlobJson } from '../../../shared/utils/api-response.util';

import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';

@Component({
  selector: 'app-loans-list',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    CommonModule,
    RouterModule,
    MatTableModule,
    MatPaginatorModule,
    MatSortModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatMenuModule,
    MatCardModule
  ],
  templateUrl: './loans-list.component.html',
  styleUrls: ['./loans-list.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoansListComponent extends BaseTableComponent<Loan> implements OnInit {
  private http = inject(HttpClient);
  private config = inject(ApiConfiguration);
  private dialog = inject(MatDialog);
  private location = inject(Location);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  customerIdFilter: number | null | undefined = undefined;

  goBack(): void {
    navigateBack(this.location, this.router, '/dashboard');
  }

  displayedColumns: string[] = ['loanNumber', 'customerName', 'loanAmount', 'balanceAmount', 'startDate', 'status', 'actions'];
  filterColumns: string[] = ['loanNumberFilter', 'customerNameFilter', 'loanAmountFilter', 'balanceAmountFilter', 'startDateFilter', 'statusFilter', 'actionsFilter'];

  override filterValues = {
    loanNumber: '',
    customerName: ''
  };

  ngOnInit(): void {
    // Custom filter predicate for multi-column search
    this.dataSource.filterPredicate = (data: Loan, filter: string) => {
      const searchTerms = JSON.parse(filter);
      const customerName = data.customer?.fullName || '';
      return (data.loanNumber || '').toLowerCase().includes(searchTerms.loanNumber)
          && customerName.toLowerCase().includes(searchTerms.customerName);
    };
    
    this.dataSource.sortingDataAccessor = (item, property) => {
      switch(property) {
        case 'customerName': return item.customer?.fullName?.toLowerCase() || '';
        case 'status': return item.isClosed ? 1 : 0;
        default: return (item as unknown as Record<string, unknown>)[property] as string | number;
      }
    };
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const customerId = Number(params.get('customerId'));
      const nextFilter = Number.isInteger(customerId) && customerId > 0 ? customerId : null;
      if (nextFilter !== this.customerIdFilter) {
        this.customerIdFilter = nextFilter;
        this.loadLoans();
        this.cdr.markForCheck();
      }
    });
  }

  loadLoans() {
    this.startLoading();
    forkJoin({
      loans: loanGetAll(this.http, this.config.rootUrl, this.customerIdFilter ? { customerId: this.customerIdFilter } : undefined),
      customers: customerGetAll(this.http, this.config.rootUrl)
    }).pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async ({ loans, customers }) => {
          const [loanRecords, customerRecords] = await Promise.all([
            parseBlobJson<Loan[]>(loans.body, []),
            parseBlobJson<Customer[]>(customers.body, [])
          ]);
          const customersById = new Map(customerRecords
            .filter(customer => customer.customerId !== undefined)
            .map(customer => [customer.customerId!, customer]));
          this.dataSource.data = loanRecords.map(loan => ({
            ...loan,
            customer: loan.customer ?? customersById.get(loan.customerId ?? -1) ?? null
          }));
          this.isLoading = false;
          this.clearError();
          this.cdr.markForCheck();
        },
        error: (err) => {
          this.setError(err, 'Failed to load loan records. Please verify your connection.');
          this.cdr.markForCheck();
        }
      });
  }

  clearCustomerFilter(): void {
    void this.router.navigate(['/loans']);
  }

  async openCreateLoanDialog() {
    const { LoanCreateComponent } = await import('../loan-create/loan-create.component');
    const dialogRef = this.dialog.open(LoanCreateComponent, {
      width: '600px',
      disableClose: true
    });

    dialogRef.afterClosed().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(result => {
      if (result === true) {
        this.loadLoans();
      }
    });
  }
}
