import { Component, OnInit, inject, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Loan } from '../../../../api/models/loan';
import { ToastService } from '../../../core/services/toast.service';
import { MatIconModule } from '@angular/material/icon';
import { CompanyConfigService, CompanySettingsDto } from '../../../core/services/company-config.service';
import { CompanyBrandingService } from '../../../core/services/company-branding.service';

export type CollectionLoanData = Loan & {
  customerName?: string;
  daysElapsed?: number;
  tenureDays?: number;
};

@Component({
  selector: 'app-collection-create',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    MatIconModule
  ],
  templateUrl: './collection-create.component.html',
  styleUrls: ['./collection-create.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionCreateComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly companyConfig = inject(CompanyConfigService);
  private readonly brandingService = inject(CompanyBrandingService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  public readonly dialogRef = inject(MatDialogRef<CollectionCreateComponent>);
  public readonly loan = inject<CollectionLoanData>(MAT_DIALOG_DATA);

  readonly outstandingBalance = Math.max(0, this.loan.balanceAmount ?? 0);
  allowMissedVisits = true;
  paymentPolicyNote = '';
  paymentModeOptions: { value: string; label: string }[] = [{ value: 'Cash', label: 'Cash' }];

  collectionForm = new FormGroup<{
    entryType: FormControl<'Payment' | 'MissedVisit'>;
    amountPaid: FormControl<number>;
    paymentMode: FormControl<string>;
    missedVisitReason: FormControl<string>;
    remarks: FormControl<string>;
  }>({
    entryType: new FormControl<'Payment' | 'MissedVisit'>('Payment', { nonNullable: true, validators: [Validators.required] }),
    amountPaid: new FormControl<number>(Math.min(this.loan?.dailyDueAmount || 0, this.outstandingBalance), {
      nonNullable: true,
      validators: [Validators.required, Validators.min(0.01), Validators.max(this.outstandingBalance)]
    }),
    paymentMode: new FormControl<string>('Cash', { nonNullable: true, validators: [Validators.required] }),
    missedVisitReason: new FormControl<string>('', { nonNullable: true }),
    remarks: new FormControl<string>('', { nonNullable: true })
  });

  isLoading = false;

  get customerDisplayName(): string {
    return this.loan.customer?.fullName || this.loan.customerName || '—';
  }

  get agingStatus(): { label: string; cssClass: string } | null {
    if (this.loan.isClosed) return { label: 'Closed', cssClass: 'status-pill--closed' };
    const raw = this.loan.status as unknown;
    const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : raw;
    if (normalized === 2 || normalized === 'red' || normalized === 'npa') {
      return { label: 'Red', cssClass: 'status-pill--red' };
    }
    if (normalized === 1 || normalized === 'yellow' || normalized === 'overdue') {
      return { label: 'Yellow', cssClass: 'status-pill--yellow' };
    }
    if (typeof this.loan.daysElapsed === 'number' && typeof this.loan.tenureDays === 'number' && this.loan.tenureDays > 0) {
      if (this.loan.daysElapsed > this.loan.tenureDays * 1.5) return { label: 'Red', cssClass: 'status-pill--red' };
      if (this.loan.daysElapsed > this.loan.tenureDays) return { label: 'Yellow', cssClass: 'status-pill--yellow' };
      return { label: 'Green', cssClass: 'status-pill--green' };
    }
    if (normalized === 0 || normalized === 'green') {
      return { label: 'Green', cssClass: 'status-pill--green' };
    }
    return null;
  }

  get dayProgressLabel(): string | null {
    if (typeof this.loan.daysElapsed === 'number' && typeof this.loan.tenureDays === 'number' && this.loan.tenureDays > 0) {
      return `Day ${this.loan.daysElapsed} / ${this.loan.tenureDays}`;
    }
    return null;
  }

  ngOnInit(): void {
    const existing = this.companyConfig.settings();
    if (existing) {
      this.applySettings(existing);
    } else {
      this.companyConfig.loadActiveConfig()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: active => this.applySettings(active.settings),
          error: () => undefined
        });
    }

    this.collectionForm.controls.entryType.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(type => {
        if (type === 'MissedVisit') {
          this.collectionForm.controls.amountPaid.setValue(0, { emitEvent: false });
          this.collectionForm.controls.amountPaid.setValidators([Validators.required, Validators.min(0), Validators.max(0)]);
          this.collectionForm.controls.missedVisitReason.setValidators([Validators.required, Validators.maxLength(300)]);
        } else {
          this.collectionForm.controls.amountPaid.setValue(
            Math.min(this.loan?.dailyDueAmount || 0, this.outstandingBalance),
            { emitEvent: false }
          );
          this.collectionForm.controls.amountPaid.setValidators([
            Validators.required,
            Validators.min(0.01),
            Validators.max(this.outstandingBalance)
          ]);
          this.collectionForm.controls.missedVisitReason.clearValidators();
        }
        this.collectionForm.controls.amountPaid.updateValueAndValidity({ emitEvent: false });
        this.collectionForm.controls.missedVisitReason.updateValueAndValidity({ emitEvent: false });
        this.cdr.markForCheck();
      });
  }

  private applySettings(settings: CompanySettingsDto): void {
    const labelMap: Record<string, string> = {
      Cash: 'Cash',
      UPI: 'UPI',
      Bank: 'Bank Transfer',
      Other: 'Other'
    };
    const filtered = (settings.enabledPaymentModes ?? []).filter(m => Boolean(labelMap[m]));
    this.paymentModeOptions = (filtered.length ? filtered : ['Cash']).map(m => ({ value: m, label: labelMap[m] }));
    this.allowMissedVisits = settings.allowMissedVisits;
    if (!this.paymentModeOptions.some(o => o.value === this.collectionForm.controls.paymentMode.value)) {
      this.collectionForm.controls.paymentMode.setValue(this.paymentModeOptions[0].value);
    }

    const notes: string[] = [];
    notes.push(settings.allowPartialPayments ? 'Partial payments allowed' : 'Full daily due expected');
    notes.push(settings.allowMultipleCollectionsPerDay ? 'Multiple entries/day allowed' : 'One entry per day');
    if (!settings.allowOverpayment) {
      notes.push('Capped at outstanding balance');
    }
    this.paymentPolicyNote = notes.join(' · ');
    this.cdr.markForCheck();
  }

  onSubmit(): void {
    if (this.isLoading) return;
    if (this.outstandingBalance <= 0) {
      this.toast.error('This loan has no outstanding balance.');
      return;
    }
    if (this.collectionForm.invalid) {
      this.collectionForm.markAllAsTouched();
      return;
    }

    this.isLoading = true;
    const formValue = this.collectionForm.getRawValue();
    const collectionCode = this.brandingService.formatCollectionCode(Date.now());

    this.http.post(`${this.config.rootUrl}/api/collections`, {
      collectionCode,
      loanId: this.loan.loanId,
      customerId: this.loan.customerId,
      amountPaid: formValue.entryType === 'MissedVisit' ? 0 : formValue.amountPaid,
      paymentMode: formValue.paymentMode,
      collectionDate: new Date().toISOString(),
      remarks: formValue.remarks || null,
      entryType: formValue.entryType,
      missedVisitReason: formValue.entryType === 'MissedVisit' ? formValue.missedVisitReason : null
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.isLoading = false;
        this.toast.success(formValue.entryType === 'MissedVisit'
          ? 'Missed visit recorded successfully'
          : 'Collection recorded successfully');
        this.dialogRef.close(true);
      },
      error: (err) => {
        console.error('Error creating collection', err);
        this.toast.error(err?.error?.error ?? err?.error?.message ?? 'Failed to record collection');
        this.isLoading = false;
        this.cdr.markForCheck();
      }
    });
  }
}
