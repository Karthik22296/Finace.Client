import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, tap, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';

export type InterestCalculationMode = 'UpfrontDeduction' | 'AddOn';
export type FeeCalculationType = 'Fixed' | 'Percent';
export type CollectionScheduleMode = 'AllDays' | 'SkipSundays' | 'SkipSundaysAndHolidays';
export type ApprovalFlowMode = 'TwoStep' | 'OneStep' | 'AutoApprove';
export type BackdatedEntryPolicy = 'None' | 'ManagerAndAbove' | 'AgentWithMaxDays';
export type RouteAssignmentMode = 'FixedPerAgent' | 'AnyInBranch';

export interface CompanySettingsDto {
  companySettingsId: number;
  companyName: string;
  currencyCode: string;
  timeZoneId: string;
  dayCutoffTime: string;
  defaultLanguage: string;
  enabledLanguages: string[];
  defaultTenureDays: number;
  allowUpfrontDeduction: boolean;
  allowAddOnInterest: boolean;
  defaultInterestMode: InterestCalculationMode;
  defaultInterestRate: number;
  minInterestRate: number;
  maxInterestRate: number;
  allowPerLoanOverride: boolean;
  processingFeeEnabled: boolean;
  processingFeeType: FeeCalculationType;
  processingFeeValue: number;
  processingFeeDeductUpfront: boolean;
  maxActiveLoansPerCustomer: number;
  allowEarlySettlementDiscount: boolean;
  collectionScheduleMode: CollectionScheduleMode;
  greenMaxDays: number;
  yellowMaxDays: number;
  latePenaltyEnabled: boolean;
  latePenaltyRatePercent: number;
  enabledPaymentModes: string[];
  allowPartialPayments: boolean;
  allowLumpSumPayments: boolean;
  allowMissedVisits: boolean;
  allowMultipleCollectionsPerDay: boolean;
  allowOverpayment: boolean;
  approvalFlowMode: ApprovalFlowMode;
  backdatedEntryPolicy: BackdatedEntryPolicy;
  agentMaxBackdateDays: number;
  requireEodCashHandover: boolean;
  routeAssignmentMode: RouteAssignmentMode;
  allowRouteCover: boolean;
  updatedBy: string;
  updatedAtUtc: string;
}

export interface CustomerFieldConfigDto {
  customerFieldConfigId: number;
  fieldKey: string;
  displayLabelEn: string;
  displayLabelTa: string;
  isVisible: boolean;
  isRequired: boolean;
  displayOrder: number;
}

export interface HolidayCalendarDto {
  holidayCalendarId: number;
  holidayDate: string;
  name: string;
  branchId: number | null;
  isActive: boolean;
}

export interface ActiveConfigResponse {
  settings: CompanySettingsDto;
  customerFields: CustomerFieldConfigDto[];
  holidays: HolidayCalendarDto[];
  currentBusinessDate: string;
}

export interface UpdateCompanySettingsRequest {
  companyName: string;
  currencyCode: string;
  timeZoneId: string;
  dayCutoffTime: string;
  defaultLanguage: string;
  enabledLanguages: string[];
  defaultTenureDays: number;
  allowUpfrontDeduction: boolean;
  allowAddOnInterest: boolean;
  defaultInterestMode: InterestCalculationMode;
  defaultInterestRate: number;
  minInterestRate: number;
  maxInterestRate: number;
  allowPerLoanOverride: boolean;
  processingFeeEnabled: boolean;
  processingFeeType: FeeCalculationType;
  processingFeeValue: number;
  processingFeeDeductUpfront: boolean;
  maxActiveLoansPerCustomer: number;
  allowEarlySettlementDiscount: boolean;
  collectionScheduleMode: CollectionScheduleMode;
  greenMaxDays: number;
  yellowMaxDays: number;
  latePenaltyEnabled: boolean;
  latePenaltyRatePercent: number;
  enabledPaymentModes: string[];
  allowPartialPayments: boolean;
  allowLumpSumPayments: boolean;
  allowMissedVisits: boolean;
  allowMultipleCollectionsPerDay: boolean;
  allowOverpayment: boolean;
  approvalFlowMode: ApprovalFlowMode;
  backdatedEntryPolicy: BackdatedEntryPolicy;
  agentMaxBackdateDays: number;
  requireEodCashHandover: boolean;
  routeAssignmentMode: RouteAssignmentMode;
  allowRouteCover: boolean;
}

export interface UpdateCustomerFieldConfigItem {
  fieldKey: string;
  displayLabelEn: string;
  displayLabelTa: string;
  isVisible: boolean;
  isRequired: boolean;
  displayOrder: number;
}

@Injectable({
  providedIn: 'root'
})
export class CompanyConfigService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api/config`;

  readonly activeConfig = signal<ActiveConfigResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  readonly settings = computed(() => this.activeConfig()?.settings ?? null);
  readonly customerFields = computed(() => this.activeConfig()?.customerFields ?? []);
  readonly enabledPaymentModes = computed(() => this.settings()?.enabledPaymentModes ?? ['Cash']);
  readonly currentBusinessDate = computed(() => this.activeConfig()?.currentBusinessDate ?? '');

  loadActiveConfig(): Observable<ActiveConfigResponse> {
    this.loading.set(true);
    this.error.set(null);
    return this.http.get<ActiveConfigResponse>(`${this.baseUrl}/active`).pipe(
      tap(config => {
        this.activeConfig.set(config);
        this.loading.set(false);
      }),
      catchError(err => {
        this.loading.set(false);
        this.error.set(err?.error?.message ?? 'Failed to load company configuration.');
        return throwError(() => err);
      })
    );
  }

  updateSettings(payload: UpdateCompanySettingsRequest): Observable<CompanySettingsDto> {
    return this.http.put<CompanySettingsDto>(`${this.baseUrl}/settings`, payload).pipe(
      tap(updated => {
        const current = this.activeConfig();
        if (current) {
          this.activeConfig.set({ ...current, settings: updated });
        }
      }),
      catchError(err => throwError(() => err))
    );
  }

  updateCustomerFields(fields: UpdateCustomerFieldConfigItem[]): Observable<CustomerFieldConfigDto[]> {
    return this.http.put<CustomerFieldConfigDto[]>(`${this.baseUrl}/customer-fields`, { fields }).pipe(
      tap(updatedFields => {
        const current = this.activeConfig();
        if (current) {
          this.activeConfig.set({ ...current, customerFields: updatedFields });
        }
      }),
      catchError(err => throwError(() => err))
    );
  }

  isFieldVisible(fieldKey: string): boolean {
    const field = this.customerFields().find(f => f.fieldKey === fieldKey);
    return field ? field.isVisible : true;
  }

  isFieldRequired(fieldKey: string): boolean {
    const field = this.customerFields().find(f => f.fieldKey === fieldKey);
    return field ? field.isRequired : false;
  }

  getFieldLabel(fieldKey: string, language: 'en' | 'ta' = 'en'): string {
    const field = this.customerFields().find(f => f.fieldKey === fieldKey);
    if (!field) {
      return fieldKey;
    }
    return language === 'ta' ? field.displayLabelTa : field.displayLabelEn;
  }
}
