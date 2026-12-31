import { ChangeDetectionStrategy, Component, OnInit, DestroyRef, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatTabsModule } from '@angular/material/tabs';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  ApprovalFlowMode,
  BackdatedEntryPolicy,
  CollectionScheduleMode,
  CompanyConfigService,
  CustomerFieldConfigDto,
  FeeCalculationType,
  InterestCalculationMode,
  RouteAssignmentMode,
  UpdateCompanySettingsRequest
} from '../../core/services/company-config.service';
import { ToastService } from '../../core/services/toast.service';
import { AuthService } from '../../core/services/auth.service';
import { SUPER_ADMIN_ONLY_ROLES } from '../../core/constants/roles';
import { PageBreadcrumbComponent } from '../../shared/components/page-breadcrumb.component';
import { SkeletonDetailComponent } from '../../shared/components/skeleton';
import { LicenseSettingsComponent } from './license-settings/license-settings.component';
import { HolidaysSettingsComponent } from './holidays-settings/holidays-settings.component';
import { BranchesSettingsComponent } from './branches-settings/branches-settings.component';
import { UsersSettingsComponent } from './users-settings/users-settings.component';
import { BrandingSettingsComponent } from './branding-settings/branding-settings.component';
import { ServicesSettingsComponent } from './services-settings/services-settings.component';

const FIELD_LABELS: Record<string, string> = {
  companyName: 'Company Name',
  currencyCode: 'Currency Code',
  timeZoneId: 'Timezone',
  dayCutoffTime: 'Day Cutoff Time',
  defaultLanguage: 'Default Language',
  defaultTenureDays: 'Default Tenure (Days)',
  defaultInterestMode: 'Default Interest Mode',
  defaultInterestRate: 'Default Interest Rate',
  minInterestRate: 'Min Interest Rate',
  maxInterestRate: 'Max Interest Rate',
  processingFeeType: 'Processing Fee Type',
  processingFeeValue: 'Processing Fee Value',
  maxActiveLoansPerCustomer: 'Max Active Loans / Customer',
  collectionScheduleMode: 'Collection Schedule',
  greenMaxDays: 'Green Status Max Days',
  yellowMaxDays: 'Yellow Status Max Days',
  latePenaltyRatePercent: 'Late Penalty Rate (%)',
  approvalFlowMode: 'Approval Flow',
  backdatedEntryPolicy: 'Backdated Entry Policy',
  agentMaxBackdateDays: 'Agent Max Backdate Days',
  routeAssignmentMode: 'Route Assignment Mode'
};

@Component({
  selector: 'app-setup',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatTabsModule,
    MatCardModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    PageBreadcrumbComponent,
    SkeletonDetailComponent,
    LicenseSettingsComponent,
    HolidaysSettingsComponent,
    BranchesSettingsComponent,
    UsersSettingsComponent,
    BrandingSettingsComponent,
    ServicesSettingsComponent
  ],
  templateUrl: './setup.component.html',
  styleUrl: './setup.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class SetupComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly configService = inject(CompanyConfigService);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly isSuperAdmin = computed(() => this.authService.hasAnyRole(SUPER_ADMIN_ONLY_ROLES));

  readonly loading = this.configService.loading;
  readonly loadError = this.configService.error;
  readonly hasLoadedConfig = signal(false);
  readonly savingSettings = signal(false);
  readonly savingFields = signal(false);
  readonly editableFields = signal<CustomerFieldConfigDto[]>([]);

  readonly paymentModeOptions = ['Cash', 'UPI', 'Bank', 'Other'];
  readonly languageOptions = [
    { code: 'en', label: 'English' },
    { code: 'ta', label: 'Tamil (தமிழ்)' }
  ];

  readonly settingsForm = this.fb.nonNullable.group({
    companyName: ['', [Validators.required, Validators.maxLength(150)]],
    currencyCode: ['INR', [Validators.required, Validators.maxLength(10)]],
    timeZoneId: ['Asia/Kolkata', Validators.required],
    dayCutoffTime: ['00:00', Validators.required],
    defaultLanguage: ['en', Validators.required],
    enabledLanguages: [['en', 'ta']],
    defaultTenureDays: [100, [Validators.required, Validators.min(1), Validators.max(3650)]],
    allowUpfrontDeduction: [true],
    allowAddOnInterest: [true],
    defaultInterestMode: ['UpfrontDeduction' as InterestCalculationMode, Validators.required],
    defaultInterestRate: [5, [Validators.required, Validators.min(0), Validators.max(100)]],
    minInterestRate: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    maxInterestRate: [100, [Validators.required, Validators.min(0), Validators.max(100)]],
    allowPerLoanOverride: [true],
    processingFeeEnabled: [false],
    processingFeeType: ['Fixed' as FeeCalculationType, Validators.required],
    processingFeeValue: [0, [Validators.min(0)]],
    processingFeeDeductUpfront: [true],
    maxActiveLoansPerCustomer: [2, [Validators.required, Validators.min(1), Validators.max(20)]],
    allowEarlySettlementDiscount: [false],
    collectionScheduleMode: ['AllDays' as CollectionScheduleMode, Validators.required],
    greenMaxDays: [100, [Validators.required, Validators.min(1)]],
    yellowMaxDays: [150, [Validators.required, Validators.min(1)]],
    latePenaltyEnabled: [false],
    latePenaltyRatePercent: [0, [Validators.min(0), Validators.max(100)]],
    enabledPaymentModes: [['Cash']],
    allowPartialPayments: [true],
    allowLumpSumPayments: [true],
    allowMissedVisits: [true],
    allowMultipleCollectionsPerDay: [false],
    allowOverpayment: [false],
    approvalFlowMode: ['TwoStep' as ApprovalFlowMode, Validators.required],
    backdatedEntryPolicy: ['ManagerAndAbove' as BackdatedEntryPolicy, Validators.required],
    agentMaxBackdateDays: [0, [Validators.min(0), Validators.max(365)]],
    requireEodCashHandover: [true],
    routeAssignmentMode: ['FixedPerAgent' as RouteAssignmentMode, Validators.required],
    allowRouteCover: [true]
  });

  ngOnInit(): void {
    this.loadConfig();
  }

  loadConfig(): void {
    this.configService.loadActiveConfig()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: active => {
          const s = active.settings;
          this.settingsForm.patchValue({
            companyName: s.companyName,
            currencyCode: s.currencyCode,
            timeZoneId: s.timeZoneId,
            dayCutoffTime: s.dayCutoffTime,
            defaultLanguage: s.defaultLanguage,
            enabledLanguages: [...s.enabledLanguages],
            defaultTenureDays: s.defaultTenureDays,
            allowUpfrontDeduction: s.allowUpfrontDeduction,
            allowAddOnInterest: s.allowAddOnInterest,
            defaultInterestMode: s.defaultInterestMode,
            defaultInterestRate: s.defaultInterestRate,
            minInterestRate: s.minInterestRate,
            maxInterestRate: s.maxInterestRate,
            allowPerLoanOverride: s.allowPerLoanOverride,
            processingFeeEnabled: s.processingFeeEnabled,
            processingFeeType: s.processingFeeType,
            processingFeeValue: s.processingFeeValue,
            processingFeeDeductUpfront: s.processingFeeDeductUpfront,
            maxActiveLoansPerCustomer: s.maxActiveLoansPerCustomer,
            allowEarlySettlementDiscount: s.allowEarlySettlementDiscount,
            collectionScheduleMode: s.collectionScheduleMode,
            greenMaxDays: s.greenMaxDays,
            yellowMaxDays: s.yellowMaxDays,
            latePenaltyEnabled: s.latePenaltyEnabled,
            latePenaltyRatePercent: s.latePenaltyRatePercent,
            enabledPaymentModes: [...s.enabledPaymentModes],
            allowPartialPayments: s.allowPartialPayments,
            allowLumpSumPayments: s.allowLumpSumPayments,
            allowMissedVisits: s.allowMissedVisits,
            allowMultipleCollectionsPerDay: s.allowMultipleCollectionsPerDay,
            allowOverpayment: s.allowOverpayment,
            approvalFlowMode: s.approvalFlowMode,
            backdatedEntryPolicy: s.backdatedEntryPolicy,
            agentMaxBackdateDays: s.agentMaxBackdateDays,
            requireEodCashHandover: s.requireEodCashHandover,
            routeAssignmentMode: s.routeAssignmentMode,
            allowRouteCover: s.allowRouteCover
          });
          this.editableFields.set(active.customerFields.map(f => ({ ...f })));
          this.hasLoadedConfig.set(true);
        },
        error: () => {
          this.toast.error('Unable to load company configuration.');
        }
      });
  }

  togglePaymentMode(mode: string, checked: boolean): void {
    const current = this.settingsForm.controls.enabledPaymentModes.value;
    const next = checked
      ? Array.from(new Set([...current, mode]))
      : current.filter(m => m !== mode);
    this.settingsForm.controls.enabledPaymentModes.setValue(next.length ? next : ['Cash']);
  }

  isPaymentModeEnabled(mode: string): boolean {
    return this.settingsForm.controls.enabledPaymentModes.value.includes(mode);
  }

  toggleFieldFlag(fieldKey: string, flag: 'isVisible' | 'isRequired', checked: boolean): void {
    this.editableFields.update(fields =>
      fields.map(field => {
        if (field.fieldKey !== fieldKey || this.isCoreField(fieldKey)) {
          return field;
        }
        if (flag === 'isVisible') {
          return { ...field, isVisible: checked, isRequired: checked ? field.isRequired : false };
        }
        return { ...field, isRequired: checked, isVisible: checked ? true : field.isVisible };
      })
    );
  }

  onFieldLabelInput(fieldKey: string, lang: 'en' | 'ta', event: Event): void {
    const input = event.target as HTMLInputElement | null;
    if (input) {
      this.updateFieldLabel(fieldKey, lang, input.value);
    }
  }

  updateFieldLabel(fieldKey: string, lang: 'en' | 'ta', value: string): void {
    this.editableFields.update(fields =>
      fields.map(field => {
        if (field.fieldKey !== fieldKey) {
          return field;
        }
        return lang === 'en'
          ? { ...field, displayLabelEn: value }
          : { ...field, displayLabelTa: value };
      })
    );
  }

  isCoreField(fieldKey: string): boolean {
    return fieldKey === 'fullName' || fieldKey === 'mobileNumber';
  }

  getInvalidFieldLabels(): string[] {
    return Object.entries(this.settingsForm.controls)
      .filter(([, control]) => control.invalid)
      .map(([key]) => FIELD_LABELS[key] ?? key);
  }

  saveSettings(): void {
    if (this.settingsForm.invalid) {
      this.settingsForm.markAllAsTouched();
      const invalidLabels = this.getInvalidFieldLabels();
      this.toast.error(`Please fix invalid fields: ${invalidLabels.join(', ')}`);
      return;
    }

    this.savingSettings.set(true);
    const payload: UpdateCompanySettingsRequest = this.settingsForm.getRawValue();
    this.configService.updateSettings(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.savingSettings.set(false);
          this.toast.success('Company settings saved. Changes apply to new loans and future entries.');
        },
        error: err => {
          this.savingSettings.set(false);
          this.toast.error(err?.error?.message ?? 'Failed to save company settings.');
        }
      });
  }

  saveCustomerFields(): void {
    this.savingFields.set(true);
    const payload = this.editableFields().map(f => ({
      fieldKey: f.fieldKey,
      displayLabelEn: f.displayLabelEn,
      displayLabelTa: f.displayLabelTa,
      isVisible: f.isVisible,
      isRequired: f.isRequired,
      displayOrder: f.displayOrder
    }));

    this.configService.updateCustomerFields(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => {
          this.savingFields.set(false);
          this.editableFields.set(updated.map(f => ({ ...f })));
          this.toast.success('Customer onboarding field configuration saved.');
        },
        error: err => {
          this.savingFields.set(false);
          this.toast.error(err?.error?.message ?? 'Failed to save field configuration.');
        }
      });
  }
}
