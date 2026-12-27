import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router } from '@angular/router';
import { goBack as navigateBack } from '../../shared/utils/navigation.util';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatSelectModule } from '@angular/material/select';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiConfiguration } from '../../../api/api-configuration';
import { reportsCustomerLedger } from '../../../api/fn/reports/reports-customer-ledger';
import { reportsHighRisk } from '../../../api/fn/reports/reports-high-risk';
import { reportsDailyCollection } from '../../../api/fn/reports/reports-daily-collection';
import { branchGetAll } from '../../../api/fn/branch/branch-get-all';
import { Branch } from '../../../api/models/branch';
import { parseBlobJson } from '../../shared/utils/api-response.util';
import { downloadBlob } from '../../shared/utils/download.util';
import { ToastService } from '../../core/services/toast.service';

import { PageBreadcrumbComponent } from '../../shared/components/page-breadcrumb.component';

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,
    CommonModule,
    FormsModule,
    MatTabsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatSelectModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class ReportsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly toast = inject(ToastService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  branches: Array<{ id: number; name: string }> = [];
  isLedgerLoading = false;
  isHighRiskLoading = false;
  isDailyCollectionLoading = false;

  ledgerForm = {
    customerId: null as number | null,
    fromDate: null as Date | null,
    toDate: null as Date | null
  };

  dailyCollectionForm = { date: new Date(), branchId: null as number | null };
  highRiskForm = { branchId: null as number | null };

  ngOnInit(): void {
    this.loadBranches();
  }

  goBack(): void {
    navigateBack(this.location, this.router, '/dashboard');
  }

  private loadBranches(): void {
    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const branches = await parseBlobJson<Branch[]>(response.body, []);
          this.branches = branches
            .filter(branch => branch.isActive !== false && branch.branchId !== undefined)
            .map(branch => ({ id: branch.branchId!, name: branch.branchName }));
          this.cdr.markForCheck();
        },
        error: () => this.toast.error('Unable to load branch filters.')
      });
  }

  private toLocalDateString(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  downloadCustomerLedger(): void {
    const { customerId, fromDate, toDate } = this.ledgerForm;
    if (!customerId || customerId <= 0) {
      this.toast.error('Enter a valid Customer ID.');
      return;
    }
    if (fromDate && toDate && fromDate > toDate) {
      this.toast.error('Start date cannot be after the end date.');
      return;
    }

    this.isLedgerLoading = true;
    reportsCustomerLedger(this.http, this.config.rootUrl, {
      customerId,
      fromDate: fromDate ? this.toLocalDateString(fromDate) : null,
      toDate: toDate ? this.toLocalDateString(toDate) : null
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (res.body) downloadBlob(res.body, `Customer_Ledger_${customerId}.pdf`);
        else this.toast.error('The report returned no file.');
        this.isLedgerLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.error('Error generating customer ledger report.');
        this.isLedgerLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  downloadHighRisk(): void {
    this.isHighRiskLoading = true;
    reportsHighRisk(this.http, this.config.rootUrl, {
      branchId: this.highRiskForm.branchId
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (res.body) downloadBlob(res.body, 'High_Risk_Defaulters.pdf');
        else this.toast.error('The report returned no file.');
        this.isHighRiskLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.error('Error generating high-risk report.');
        this.isHighRiskLoading = false;
        this.cdr.markForCheck();
      }
    });
  }

  downloadDailyCollection(): void {
    if (!this.dailyCollectionForm.date) {
      this.toast.error('Please select a date.');
      return;
    }

    const date = this.toLocalDateString(this.dailyCollectionForm.date);
    this.isDailyCollectionLoading = true;
    reportsDailyCollection(this.http, this.config.rootUrl, {
      date,
      branchId: this.dailyCollectionForm.branchId
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: res => {
        if (res.body) downloadBlob(res.body, `Daily_Collection_${date}.pdf`);
        else this.toast.error('The report returned no file.');
        this.isDailyCollectionLoading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.toast.error('Error generating daily collection report.');
        this.isDailyCollectionLoading = false;
        this.cdr.markForCheck();
      }
    });
  }
}
