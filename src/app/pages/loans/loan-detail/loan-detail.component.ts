import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { loanGetById } from '../../../../api/fn/loan/loan-get-by-id';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Loan } from '../../../../api/models/loan';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { goBack as navigateBack } from '../../../shared/utils/navigation.util';

import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';

@Component({
  selector: 'app-loan-detail',
  standalone: true,
  imports: [
    PageBreadcrumbComponent,CommonModule, RouterModule, MatCardModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  templateUrl: './loan-detail.component.html',
  styleUrl: './loan-detail.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  loan: Loan | null = null;
  isLoading = true;
  error = '';

  ngOnInit(): void {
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

  loadLoan(id = Number(this.route.snapshot.paramMap.get('id'))): void {
    if (!Number.isInteger(id) || id <= 0) return;
    this.isLoading = true;
    this.error = '';
    loanGetById(this.http, this.config.rootUrl, { id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          this.loan = await parseBlobJson<Loan | null>(response.body, null);
          if (!this.loan) this.error = 'Loan details were not returned by the server.';
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.error = 'Unable to load this loan. Please try again.';
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });
  }

  goBack(): void {
    navigateBack(this.location, this.router, '/loans');
  }
}
