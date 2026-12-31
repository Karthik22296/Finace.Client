import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { Subscription } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { branchGetAll } from '../../../../api/fn/branch/branch-get-all';
import { BRANCH_LEADERS_AND_ABOVE_ROLES, CONFIGURE_COMPANY_ROLES } from '../../../core/constants/roles';
import { AuthService } from '../../../core/services/auth.service';
import {
  CashHandoverResponse,
  CashHandoverStatus,
  CashHandoversService
} from '../../../core/services/cash-handovers.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageBreadcrumbComponent } from '../../../shared/components/page-breadcrumb.component';
import { extractHttpErrorMessage, parseBlobJson } from '../../../shared/utils/api-response.util';
import { todayLocalDate, toLocalDateString } from '../../../shared/utils/local-date.util';

interface BranchOption {
  branchId: number;
  branchName: string;
  isActive: boolean;
}

const INR_FORMAT = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2
});

function currentLocalDate(): string {
  return toLocalDateString(todayLocalDate());
}

@Component({
  selector: 'app-cash-handovers',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    PageBreadcrumbComponent
  ],
  templateUrl: './cash-handovers.component.html',
  styleUrl: './cash-handovers.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CashHandoversComponent implements OnInit {
  private readonly handoversService = inject(CashHandoversService);
  private readonly authService = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly canVerify = computed(() => this.authService.hasAnyRole(BRANCH_LEADERS_AND_ABOVE_ROLES));
  readonly isPlatformOrOwner = computed(() => this.authService.hasAnyRole(CONFIGURE_COMPANY_ROLES));

  readonly handovers = signal<CashHandoverResponse[]>([]);
  readonly branches = signal<BranchOption[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly dateFilter = signal('');
  readonly submitting = signal(false);
  readonly submitError = signal<string | null>(null);
  readonly submitConflict = signal(false);
  readonly verifyingId = signal<number | null>(null);
  readonly selectedVerifyId = signal<number | null>(null);

  private loadSub: Subscription | null = null;

  readonly pendingCount = computed(() => this.handovers().filter(h => h.status === 'Submitted').length);
  readonly verifiedCount = computed(() => this.handovers().filter(h => h.status === 'Verified').length);
  readonly discrepancyCount = computed(() => this.handovers().filter(h => h.status === 'Discrepancy').length);

  readonly submitForm = new FormGroup<{
    businessDate: FormControl<string>;
    actualCashHandedOver: FormControl<number>;
    branchId: FormControl<number | null>;
    remarks: FormControl<string>;
  }>({
    businessDate: new FormControl(currentLocalDate(), { nonNullable: true, validators: [Validators.required] }),
    actualCashHandedOver: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    branchId: new FormControl<number | null>(null),
    remarks: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(300)] })
  });

  readonly verifyRemarksControl = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(300)]
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.loadSub?.unsubscribe());
    this.loadHandovers();
    if (this.isPlatformOrOwner()) {
      this.loadBranches();
    }
  }

  formatCurrency(amount: number): string {
    return INR_FORMAT.format(amount);
  }

  getStatusPillClass(status: CashHandoverStatus): string {
    switch (status) {
      case 'Verified':
        return 'status-pill status-pill--green';
      case 'Discrepancy':
        return 'status-pill status-pill--red';
      case 'Submitted':
      default:
        return 'status-pill status-pill--warning';
    }
  }

  loadHandovers(): void {
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(null);

    const date = this.dateFilter().trim();
    this.loadSub = this.handoversService.getAll({ date: date || null })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: list => {
          this.handovers.set(Array.isArray(list) ? list : []);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.loadError.set(extractHttpErrorMessage(err, 'Unable to load cash handovers.'));
        }
      });
  }

  loadBranches(): void {
    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<BranchOption[]>(response.body, []);
          this.branches.set(Array.isArray(data) ? data.filter(b => b.isActive !== false) : []);
        },
        error: () => {
          // Non-blocking lookup failure
        }
      });
  }

  onDateFilterChange(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    this.dateFilter.set(input?.value ?? '');
    this.loadHandovers();
  }

  clearDateFilter(): void {
    if (!this.dateFilter()) {
      return;
    }
    this.dateFilter.set('');
    this.loadHandovers();
  }

  submitHandover(): void {
    if (this.submitForm.invalid) {
      this.submitForm.markAllAsTouched();
      return;
    }

    const raw = this.submitForm.getRawValue();
    if (this.isPlatformOrOwner() && !(raw.branchId && raw.branchId > 0)) {
      this.submitConflict.set(false);
      this.submitError.set('Please select a branch before submitting the handover.');
      return;
    }

    this.submitting.set(true);
    this.submitError.set(null);
    this.submitConflict.set(false);

    this.handoversService.submit({
      businessDate: raw.businessDate,
      actualCashHandedOver: raw.actualCashHandedOver,
      remarks: raw.remarks.trim() || null,
      branchId: this.isPlatformOrOwner() ? raw.branchId : null
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: created => {
          this.submitting.set(false);
          const activeDateFilter = this.dateFilter().trim();
          if (!activeDateFilter || created.businessDate === activeDateFilter) {
            this.handovers.update(list => [created, ...list]);
          }
          this.submitForm.patchValue({ actualCashHandedOver: 0, remarks: '' });
          this.toast.success(`Cash handover submitted for ${created.businessDate}.`);
        },
        error: (err: unknown) => {
          this.submitting.set(false);
          const isConflict = err instanceof HttpErrorResponse && err.status === 409;
          this.submitConflict.set(isConflict);
          const message = extractHttpErrorMessage(
            err,
            isConflict
              ? 'A cash handover has already been submitted for this date.'
              : 'Failed to submit cash handover.'
          );
          this.submitError.set(message);
          this.toast.error(message);
        }
      });
  }

  openVerifyControls(handoverId: number): void {
    this.selectedVerifyId.set(handoverId);
    this.verifyRemarksControl.setValue('');
  }

  cancelVerify(): void {
    this.selectedVerifyId.set(null);
    this.verifyRemarksControl.setValue('');
  }

  verifyHandover(handover: CashHandoverResponse, status: 'Verified' | 'Discrepancy'): void {
    this.verifyingId.set(handover.cashHandoverId);
    const remarks = this.verifyRemarksControl.value.trim() || null;

    this.handoversService.verify(handover.cashHandoverId, { status, remarks })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => {
          this.verifyingId.set(null);
          this.selectedVerifyId.set(null);
          this.verifyRemarksControl.setValue('');
          this.handovers.update(list =>
            list.map(h => (h.cashHandoverId === updated.cashHandoverId ? updated : h))
          );
          this.toast.success(`Handover #${updated.cashHandoverId} marked as ${updated.status}.`);
        },
        error: (err: unknown) => {
          this.verifyingId.set(null);
          this.toast.error(extractHttpErrorMessage(err, 'Failed to update handover verification status.'));
        }
      });
  }
}
