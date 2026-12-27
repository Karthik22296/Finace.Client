import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router } from '@angular/router';
import { goBack as navigateBack } from '../../../shared/utils/navigation.util';
import { HttpClient } from '@angular/common/http';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatCardModule } from '@angular/material/card';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin } from 'rxjs';
import { loanGetAll } from '../../../../api/fn/loan/loan-get-all';
import { collectionGetAll } from '../../../../api/fn/collection/collection-get-all';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Loan } from '../../../../api/models/loan';
import { Customer } from '../../../../api/models/customer';
import { Collection } from '../../../../api/models/collection';
import { AuthService } from '../../../core/services/auth.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';

@Component({
  selector: 'app-collection-route',
  standalone: true,
  imports: [
    CommonModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDialogModule,
    MatCardModule
  ],
  templateUrl: './collection-route.component.html',
  styleUrls: ['./collection-route.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionRouteComponent implements OnInit {
  private http = inject(HttpClient);
  private config = inject(ApiConfiguration);
  private authService = inject(AuthService);
  private dialog = inject(MatDialog);
  private location = inject(Location);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);

  activeLoans: Loan[] = [];
  searchTerm = '';

  get filteredLoans(): Loan[] {
    const term = this.searchTerm.trim().toLowerCase();
    if (!term) return this.activeLoans;
    return this.activeLoans.filter(loan =>
      String(loan.loanNumber ?? '').toLowerCase().includes(term)
      || String(loan.loanId ?? '').includes(term)
      || String(loan.customerId ?? '').includes(term)
      || String(loan.customer?.fullName ?? '').toLowerCase().includes(term)
    );
  }
  displayedColumns: string[] = ['loanNumber', 'customer', 'principal', 'balance', 'expectedDue', 'status', 'actions'];
  isLoading = true;
  hasError = false;
  errorMessage = '';

  goBack(): void {
    navigateBack(this.location, this.router, '/dashboard');
  }

  ngOnInit(): void {
    this.loadActiveLoans();
  }

  private toLocalDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  loadActiveLoans(): void {
    this.isLoading = true;
    this.hasError = false;
    this.errorMessage = '';

    const user = this.authService.currentUser();
    const roles = user?.roles ?? [];
    const isManager = roles.some(role => ['Admin', 'Manager'].includes(role))
      || ['Admin', 'Manager'].includes(user?.role ?? '');
    const collectionParams = {
      date: this.toLocalDateString(new Date()),
      branchId: user?.branchId ?? undefined,
      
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
        const branchCustomerIds = new Set(customers.map(customer => customer.customerId).filter((id): id is number => id !== undefined));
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
        this.isLoading = false;
        this.cdr.markForCheck();
        } catch (err) {
          console.error('Error processing today’s collection route', err);
          this.isLoading = false;
          this.hasError = true;
          this.errorMessage = 'Unable to process today’s collection route. Please retry.';
          this.cdr.markForCheck();
        }
      },
      error: err => {
        console.error('Error loading today’s collection route', err);
        this.isLoading = false;
        this.hasError = true;
        this.errorMessage = 'Unable to load today’s collection route. Please retry.';
        this.cdr.markForCheck();
      }
    });
  }

  async openCollectDialog(loan: Loan) {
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
