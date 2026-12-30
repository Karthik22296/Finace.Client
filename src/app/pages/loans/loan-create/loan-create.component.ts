import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { customerGetAll } from '../../../../api/fn/customer/customer-get-all';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { ToastService } from '../../../core/services/toast.service';
import { Customer } from '../../../../api/models/customer';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { CompanyConfigService, InterestCalculationMode } from '../../../core/services/company-config.service';

@Component({
  selector: 'app-loan-create',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDialogModule,
    MatDatepickerModule,
    MatNativeDateModule
  ],
  templateUrl: './loan-create.component.html',
  styleUrls: ['./loan-create.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoanCreateComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly companyConfig = inject(CompanyConfigService);
  private readonly dialogRef = inject(MatDialogRef<LoanCreateComponent>, { optional: true });
  private readonly data = inject<{ customerId?: number } | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly toastService = inject(ToastService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  isLoading = false;
  customers: Customer[] = [];
  dailyDueAmount = 0;
  disbursedAmount = 0;
  interestAmount = 0;
  totalPayable = 0;
  expectedEndDate: Date | null = null;
  minInterestRate = 0;
  maxInterestRate = 100;
  allowPerLoanOverride = true;
  availableModes: { value: InterestCalculationMode; label: string }[] = [
    { value: 'UpfrontDeduction', label: 'Upfront Deduction' },
    { value: 'AddOn', label: 'Add-on Interest' }
  ];

  todayDate = this.toLocalDateString(new Date());
  defaultLoanNumber = 'LN-' + Math.floor(1000 + Math.random() * 9000);

  loanForm = this.fb.group({
    customerId: [null as number | null, [Validators.required]],
    loanNumber: [this.defaultLoanNumber, [Validators.required]],
    loanAmount: [10000, [Validators.required, Validators.min(100)]],
    interestMode: ['UpfrontDeduction' as InterestCalculationMode, [Validators.required]],
    interestRate: [5, [Validators.required, Validators.min(0), Validators.max(100)]],
    tenureDays: [100, [Validators.required, Validators.min(1), Validators.max(3650)]],
    startDate: [this.parseLocalDate(this.todayDate) as Date | string | null, [Validators.required]]
  });

  private toLocalDateString(value: Date | string | null | undefined): string {
    if (!value) return '';
    if (typeof value === 'string') return value.slice(0, 10);
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private parseLocalDate(value: Date | string | null | undefined): Date | null {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (match) {
      return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  ngOnInit(): void {
    this.loadActiveCustomers();
    this.applyCompanyDefaults();

    if (this.data?.customerId) {
      this.loanForm.patchValue({ customerId: this.data.customerId });
    }

    this.loanForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.calculateDailyDue();
      });
    this.calculateDailyDue();
  }

  private applyCompanyDefaults(): void {
    const existing = this.companyConfig.settings();
    if (existing) {
      this.patchSettings(existing);
      return;
    }

    this.companyConfig.loadActiveConfig()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: active => {
          this.patchSettings(active.settings);
        },
        error: () => {
          this.calculateDailyDue();
        }
      });
  }

  private patchSettings(s: {
    allowUpfrontDeduction: boolean;
    allowAddOnInterest: boolean;
    allowPerLoanOverride: boolean;
    defaultInterestMode: InterestCalculationMode;
    defaultInterestRate: number;
    minInterestRate: number;
    maxInterestRate: number;
    defaultTenureDays: number;
  }): void {
    const modes: { value: InterestCalculationMode; label: string }[] = [];
    if (s.allowUpfrontDeduction) modes.push({ value: 'UpfrontDeduction', label: 'Upfront Deduction' });
    if (s.allowAddOnInterest) modes.push({ value: 'AddOn', label: 'Add-on Interest' });
    this.availableModes = modes.length ? modes : [{ value: 'UpfrontDeduction', label: 'Upfront Deduction' }];
    this.allowPerLoanOverride = s.allowPerLoanOverride;
    this.minInterestRate = s.minInterestRate ?? 0;
    this.maxInterestRate = s.maxInterestRate ?? 100;

    this.loanForm.controls.interestRate.setValidators([
      Validators.required,
      Validators.min(this.minInterestRate),
      Validators.max(this.maxInterestRate)
    ]);

    this.loanForm.patchValue({
      interestMode: s.defaultInterestMode,
      interestRate: s.defaultInterestRate,
      tenureDays: s.defaultTenureDays
    }, { emitEvent: false });

    this.loanForm.controls.interestRate.updateValueAndValidity({ emitEvent: false });

    if (!s.allowPerLoanOverride) {
      this.loanForm.controls.interestMode.disable({ emitEvent: false });
      this.loanForm.controls.interestRate.disable({ emitEvent: false });
    } else {
      this.loanForm.controls.interestMode.enable({ emitEvent: false });
      this.loanForm.controls.interestRate.enable({ emitEvent: false });
    }
    this.calculateDailyDue();
  }

  loadActiveCustomers(): void {
    customerGetAll(this.http, this.config.rootUrl, { isActive: true })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async (response) => {
          this.customers = await parseBlobJson<Customer[]>(response.body, []);
          if (this.data?.customerId) {
            this.loanForm.patchValue({ customerId: this.data.customerId });
          }
          this.cdr.markForCheck();
        },
        error: (err) => {
          console.error('Error loading customers', err);
          this.toastService.error('Unable to load active customers.');
          this.cdr.markForCheck();
        }
      });
  }

  calculateDailyDue(): void {
    const raw = this.loanForm.getRawValue();
    const principal = Number(raw.loanAmount) || 0;
    const rate = Number(raw.interestRate) || 0;
    const tenure = Math.max(1, Number(raw.tenureDays) || 100);
    const mode = raw.interestMode ?? 'UpfrontDeduction';

    this.interestAmount = Math.round(principal * (rate / 100) * 100) / 100;
    if (mode === 'UpfrontDeduction') {
      this.disbursedAmount = Math.max(0, principal - this.interestAmount);
      this.totalPayable = principal;
    } else {
      this.disbursedAmount = principal;
      this.totalPayable = principal + this.interestAmount;
    }
    this.dailyDueAmount = Math.round((this.totalPayable / tenure) * 100) / 100;

    const startDateStr = this.toLocalDateString(raw.startDate);
    if (startDateStr) {
      const start = this.parseLocalDate(startDateStr);
      if (start) {
        const end = new Date(start);
        end.setDate(end.getDate() + tenure);
        this.expectedEndDate = end;
      } else {
        this.expectedEndDate = null;
      }
    } else {
      this.expectedEndDate = null;
    }

    this.cdr.markForCheck();
  }

  onSubmit(): void {
    if (this.loanForm.invalid) return;

    this.isLoading = true;
    const raw = this.loanForm.getRawValue();
    const dateStr = this.toLocalDateString(raw.startDate) + 'T00:00:00Z';

    this.http.post(`${this.config.rootUrl}/api/loans`, {
      customerId: raw.customerId!,
      loanNumber: raw.loanNumber!,
      loanAmount: raw.loanAmount!,
      dailyDueAmount: this.dailyDueAmount,
      startDate: dateStr,
      interestMode: raw.interestMode,
      interestRate: raw.interestRate,
      tenureDays: raw.tenureDays
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.isLoading = false;
        this.toastService.success('Loan created successfully');
        if (this.dialogRef) {
          this.dialogRef.close(true);
        } else {
          void this.router.navigate(['/loans']);
        }
      },
      error: (err) => {
        this.isLoading = false;
        console.error('Error creating loan', err);
        this.toastService.error(err?.error?.message ?? 'Failed to create loan');
        this.cdr.markForCheck();
      }
    });
  }

  onCancel(): void {
    if (this.dialogRef) {
      this.dialogRef.close(false);
    } else {
      this.location.back();
    }
  }
}
