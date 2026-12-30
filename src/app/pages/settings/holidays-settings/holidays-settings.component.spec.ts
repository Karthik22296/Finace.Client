import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import {
  ActiveConfigResponse,
  CompanyConfigService,
  CompanySettingsDto,
  HolidayCalendarDto
} from '../../../core/services/company-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { HolidaysSettingsComponent } from './holidays-settings.component';

function jsonBlob(payload: unknown): Blob {
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 10));
}

describe('HolidaysSettingsComponent', () => {
  const rootUrl = 'https://api.example.test';
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let activeConfigSignal: ReturnType<typeof signal<ActiveConfigResponse | null>>;
  let settingsSignal: ReturnType<typeof signal<CompanySettingsDto | null>>;
  let configServiceSpy: jasmine.SpyObj<CompanyConfigService>;
  let component: HolidaysSettingsComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<HolidaysSettingsComponent>>;

  const baseHolidays: HolidayCalendarDto[] = [
    { holidayCalendarId: 2, holidayDate: '2026-11-08', name: 'Diwali', branchId: 1, isActive: true },
    { holidayCalendarId: 1, holidayDate: '2026-01-14', name: 'Pongal', branchId: null, isActive: true },
    { holidayCalendarId: 3, holidayDate: '2026-08-15', name: 'Old Holiday', branchId: null, isActive: false }
  ];

  const baseConfig: ActiveConfigResponse = {
    settings: { collectionScheduleMode: 'SkipSundaysAndHolidays' } as CompanySettingsDto,
    customerFields: [],
    holidays: baseHolidays,
    currentBusinessDate: '2026-12-30'
  };

  beforeEach(async () => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    activeConfigSignal = signal<ActiveConfigResponse | null>(baseConfig);
    settingsSignal = signal<CompanySettingsDto | null>(baseConfig.settings);
    configServiceSpy = jasmine.createSpyObj<CompanyConfigService>(
      'CompanyConfigService',
      ['loadActiveConfig'],
      { activeConfig: activeConfigSignal, settings: settingsSignal }
    );
    configServiceSpy.loadActiveConfig.and.returnValue(of(baseConfig));

    await TestBed.configureTestingModule({
      imports: [HolidaysSettingsComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: CompanyConfigService, useValue: configServiceSpy },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(HolidaysSettingsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  it('loads branches and derives sorted active holiday rows with scope labels', async () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/branches`).flush(
      jsonBlob([{ branchId: 1, branchName: 'Madurai Main', isActive: true }])
    );
    await flushAsync();

    expect(component.holidayForm.controls.holidayDate.value).toEqual(new Date(2026, 11, 30));
    expect(component.scheduleUsesHolidays()).toBeTrue();
    const rows = component.holidayRows();
    expect(rows.length).toBe(2);
    expect(rows[0].name).toBe('Pongal');
    expect(rows[0].isCompanyWide).toBeTrue();
    expect(rows[0].scopeLabel).toBe('Company-wide');
    expect(rows[1].name).toBe('Diwali');
    expect(rows[1].scopeLabel).toBe('Madurai Main');
  });

  it('handles branch load failures gracefully without blocking holidays', async () => {
    component.loadBranches();
    http.expectOne(`${rootUrl}/api/branches`).flush(jsonBlob({ message: 'fail' }), {
      status: 500,
      statusText: 'Server Error'
    });
    await flushAsync();

    expect(component.branchesError()).toContain('Branch list unavailable');
    expect(component.holidayRows()[1].scopeLabel).toBe('Branch #1');
  });

  it('validates holiday form and posts new holiday then reloads config', async () => {
    component.holidayForm.patchValue({ holidayDate: '2026-04-14', name: '   ', branchId: null });
    component.addHoliday();
    expect(toast.error).toHaveBeenCalledWith('Holiday name is required.');

    component.holidayForm.patchValue({ holidayDate: '2026-04-14', name: 'Tamil New Year', branchId: null });
    component.addHoliday();
    const req = http.expectOne(`${rootUrl}/api/config/holidays`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      holidayDate: '2026-04-14',
      name: 'Tamil New Year',
      branchId: null
    });
    req.flush({
      holidayCalendarId: 10,
      holidayDate: '2026-04-14',
      name: 'Tamil New Year',
      branchId: null,
      isActive: true
    });
    await flushAsync();

    expect(configServiceSpy.loadActiveConfig).toHaveBeenCalledTimes(1);
    expect(component.holidayForm.controls.name.value).toBe('');
    expect(toast.success).toHaveBeenCalledWith('Holiday "Tamil New Year" added.');
  });

  it('shows permission error on 403 when adding holiday', async () => {
    component.holidayForm.patchValue({ holidayDate: '2026-05-01', name: 'May Day', branchId: null });
    component.addHoliday();
    http.expectOne(`${rootUrl}/api/config/holidays`).flush(null, { status: 403, statusText: 'Forbidden' });
    await flushAsync();

    expect(component.saving()).toBeFalse();
    expect(toast.error).toHaveBeenCalledWith('You do not have permission to manage this holiday scope.');
  });

  it('confirms and deletes a holiday then reloads active config', async () => {
    const row = component.holidayRows()[0];
    component.requestDelete(row.holidayCalendarId);
    expect(component.confirmingDeleteId()).toBe(row.holidayCalendarId);

    component.cancelDelete();
    expect(component.confirmingDeleteId()).toBeNull();

    component.requestDelete(row.holidayCalendarId);
    component.confirmDelete(row);
    const req = http.expectOne(`${rootUrl}/api/config/holidays/${row.holidayCalendarId}`);
    expect(req.request.method).toBe('DELETE');
    req.flush(null);
    await flushAsync();

    expect(configServiceSpy.loadActiveConfig).toHaveBeenCalledTimes(1);
    expect(component.confirmingDeleteId()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Holiday "Pongal" removed.');
  });

  it('shows error toast when holiday deletion reload fails', async () => {
    configServiceSpy.loadActiveConfig.and.returnValue(throwError(() => new Error('boom')));
    const row = component.holidayRows()[0];
    component.confirmDelete(row);
    http.expectOne(`${rootUrl}/api/config/holidays/${row.holidayCalendarId}`).flush(null);
    await flushAsync();

    expect(component.deletingId()).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('Failed to remove holiday.');
  });
});
