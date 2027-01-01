import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { DEFAULT_SERVICE_FLAGS, FeatureFlagsService } from '../../../core/services/feature-flags.service';
import { ToastService } from '../../../core/services/toast.service';
import { ServicesSettingsComponent } from './services-settings.component';

describe('ServicesSettingsComponent', () => {
  let flagsService: jasmine.SpyObj<FeatureFlagsService>;
  let toast: jasmine.SpyObj<ToastService>;
  let component: ServicesSettingsComponent;

  beforeEach(async () => {
    flagsService = jasmine.createSpyObj<FeatureFlagsService>('FeatureFlagsService', ['loadFlags', 'updateFlags']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    flagsService.loadFlags.and.returnValue(of({
      ...DEFAULT_SERVICE_FLAGS,
      enableEmailPasswordReset: true
    }));

    await TestBed.configureTestingModule({
      imports: [ServicesSettingsComponent, NoopAnimationsModule],
      providers: [
        { provide: FeatureFlagsService, useValue: flagsService },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ServicesSettingsComponent);
    component = fixture.componentInstance;
  });

  it('loads flags on init and patches the typed form', () => {
    component.ngOnInit();
    expect(component.form.controls.enableEmailPasswordReset.value).toBeTrue();
    expect(component.form.controls.enableReceipts.value).toBeTrue();
  });

  it('saves updated flags and shows success toast', () => {
    flagsService.updateFlags.and.returnValue(of(DEFAULT_SERVICE_FLAGS));
    component.form.patchValue({ enableSmsNotifications: true });
    component.save();

    expect(flagsService.updateFlags).toHaveBeenCalledWith(jasmine.objectContaining({ enableSmsNotifications: true }));
    expect(component.saving()).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Service flags updated.');
  });

  it('shows inline error and toast when saving fails', () => {
    flagsService.updateFlags.and.returnValue(
      throwError(() => new HttpErrorResponse({ error: { message: 'SuperAdmin required.' }, status: 403 }))
    );
    component.save();

    expect(component.saving()).toBeFalse();
    expect(component.saveError()).toBe('SuperAdmin required.');
    expect(toast.error).toHaveBeenCalledWith('SuperAdmin required.');
  });
});
