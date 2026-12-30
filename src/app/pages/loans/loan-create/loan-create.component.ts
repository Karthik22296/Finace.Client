import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormControl, ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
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
import { parseLocalDate, toLocalDateString } from '../../../shared/utils/local-date.util';
import { CompanyConfigService, InterestCalculationMode } from '../../../core/services/company-config.service';
import { CompanyBrandingService } from '../../../core/services/company-branding.service';

const QUICK_AMOUNT_PRESETS: readonly number[] = [2000, 5000, 10000, 15000, 20000, 25000];
const MAX_AUTOCOMPLETE_RESULTS = 20;

@Component({
  selector: 'app-loan-create',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatAutocompleteModule,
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
  private readonly brandingService = inject(CompanyBrandingService);
  private readonly dialogRef = inject(MatDialogRef<LoanCreateComponent>, { optional: true });
  private readonly data = inject<{ customerId?: number } | null>(MAT_DIALOG_DATA, { optional: true });
  private readonly toastService = inject(ToastService);
  private readonly location = inject(Location);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly quickAmounts = QUICK_AMOUNT_PRESETS;
  readonly customerSearchControl = new FormControl<string | Customer>('', { nonNullable: true });
  readonly displayCustomer = (value: Customer | string | null): string => {
    if (!value) return '';
    return typeof value === 'string' ? value : (value.fullName ?? '');
  };

  isLoading = false;
  customers: Customer[] = [];
  filteredCustomers: Customer[] = [];
  selectedCustomer: Customer | null = null;
  dailyDueAmount = 0;
  disbursedAmount = 0;
  interestAmount = 0;
  totalPayable = 0;
  principalSharePct = 95;
  interestSharePct = 5;
  expectedEndDate: Date | null = null;
  minInterestRate = 0;
  maxInterestRate = 100;
  allowPerLoanOverride = true;
  availableModes: { value: InterestCalculationMode; label: string }[] = [
    { value: 'UpfrontDeduction', label: 'Upfront Deduction' },
    { value: 'AddOn', label: 'Add-on Interest' }
  ];

  todayDate = this.toLocalDateString(new Date());
  defaultLoanNumber = this.brandingService.formatLoanNumber(Math.floor(1000 + Math.random() * 9000));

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
    return toLocalDateString(value);
  }

  private parseLocalDate(value: Date | string | null | undefined): Date | null {
    return parseLocalDate(value);
  }

  formatCustomerCode(id?: number | null): string {
    return this.brandingService.formatCustomerCode(id);
  }

  getInitials(name?: string | null): string {
    if (!name) return 'CU';
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'CU';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  ngOnInit(): void {
    this.loadActiveCustomers();
    this.applyCompanyDefaults();

    if (this.data?.customerId) {
      this.loanForm.patchValue({ customerId: this.data.customerId });
    }

    this.customerSearchControl.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(query => {
        if (typeof query !== 'string') return;
        this.filterCustomers(query);
        if (this.selectedCustomer && query !== this.selectedCustomer.fullName) {
          this.selectedCustomer = null;
          this.loanForm.controls.customerId.setValue(null, { emitEvent: false });
          this.loanForm.controls.customerId.markAsTouched();
        }
        this.cdr.markForCheck();
      });

    this.loanForm.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.calculateDailyDue();
      });
    this.calculateDailyDue();
  }

  filterCustomers(query: string): void {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      this.filteredCustomers = this.customers.slice(0, MAX_AUTOCOMPLETE_RESULTS);
      return;
    }

const isPhoneLikeQuery = /^[\d\s\-+()]+$/.test(trimmed);
    const digits = isPhoneLikeQuery ? trimmed.replace(/\D/g, '') : '';
    const results: Customer[] = [];
    for (const c of this.customers) {
      const name = (c.fullName ?? '').toLowerCase();
      const code = this.formatCustomerCode(c.customerId).toLowerCase();
      const idStr = String(c.customerId ?? '');
      const mobile = (c.mobileNumber ?? '').toLowerCase();

      const match =
        name.includes(trimmed) ||
        code.includes(trimmed) ||
        idStr.includes(trimmed) ||
        (Boolean(digits) && mobile.replace(/\D/g, '').includes(digits));

      if (match) {
        results.push(c);
        if (results.length >= MAX_AUTOCOMPLETE_RESULTS) break;
      }
    }
    this.filteredCustomers = results;
  }

  onCustomerSelected(event: MatAutocompleteSelectedEvent): void {
    const customer = event.option.value as Customer | null;
    if (!customer?.customerId) return;
    this.selectCustomer(customer);
  }

  selectCustomer(customer: Customer): void {
    this.selectedCustomer = customer;
    this.loanForm.controls.customerId.setValue(customer.customerId ?? null);
    this.customerSearchControl.setValue(customer.fullName ?? '', { emitEvent: false });
    this.filterCustomers('');
    this.cdr.markForCheck();
  }

  clearCustomer(): void {
    this.selectedCustomer = null;
    this.loanForm.controls.customerId.setValue(null);
    this.loanForm.controls.customerId.markAsTouched();
    this.customerSearchControl.setValue('', { emitEvent: false });
    this.filterCustomers('');
    this.cdr.markForCheck();
  }

  selectQuickAmount(amount: number): void {
    this.loanForm.controls.loanAmount.setValue(amount);
    this.loanForm.controls.loanAmount.markAsDirty();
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
          const currentSearch = this.customerSearchControl.value;
          this.filterCustomers(typeof currentSearch === 'string' ? currentSearch : '');
          if (this.data?.customerId) {
            const match = this.customers.find(c => c.customerId === this.data?.customerId);
            if (match) {
              this.selectCustomer(match);
            } else {
              this.loanForm.patchValue({ customerId: this.data.customerId });
            }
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

    if (this.totalPayable > 0) {
      this.interestSharePct = Math.min(100, Math.max(0, Math.round((this.interestAmount / this.totalPayable) * 100)));
      this.principalSharePct = 100 - this.interestSharePct;
    } else {
      this.principalSharePct = 100;
      this.interestSharePct = 0;
    }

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
