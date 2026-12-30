import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
  BRAND_THEME_PRESETS,
  CompanyBrandingService
} from '../../../core/services/company-branding.service';
import { CompanyConfigService, CompanySettingsDto } from '../../../core/services/company-config.service';
import { ToastService } from '../../../core/services/toast.service';
import { BrandingSettingsComponent } from './branding-settings.component';

describe('BrandingSettingsComponent', () => {
  let component: BrandingSettingsComponent;
  let brandingService: CompanyBrandingService;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(async () => {
    localStorage.clear();
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);

    await TestBed.configureTestingModule({
      imports: [BrandingSettingsComponent, NoopAnimationsModule],
      providers: [
        { provide: CompanyConfigService, useValue: { settings: signal<CompanySettingsDto | null>({ companyName: 'Daily Finance' } as CompanySettingsDto) } },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();

    brandingService = TestBed.inject(CompanyBrandingService);
    const fixture = TestBed.createComponent(BrandingSettingsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('applies a theme preset and saves branding', () => {
    const karpagam = BRAND_THEME_PRESETS.find(p => p.id === 'karpagam')!;
    component.onPresetClick(karpagam);
    component.form.patchValue({ companyName: 'Karpagam Finance', logoUrl: 'https://cdn.example.com/logo.png' });
    component.saveBranding();

    expect(brandingService.branding().primaryColor).toBe('#0b2545');
    expect(brandingService.branding().accentColor).toBe('#2e7d32');
    expect(brandingService.branding().companyName).toBe('Karpagam Finance');
    expect(toast.success).toHaveBeenCalledWith('Company branding & theme applied.');
  });

  it('validates hex colors and rejects unsafe logo URLs', () => {
    component.form.controls.primaryColor.setValue('not-a-hex');
    component.saveBranding();
    expect(toast.error).toHaveBeenCalled();

    component.form.controls.primaryColor.setValue('#0b2545');
    component.form.controls.logoUrl.setValue('javascript:alert(1)');
    component.onLogoUrlBlur();
    expect(component.uploadError()).toContain('Logo URL must start with');
  });

  it('resets branding back to default monochrome', () => {
    component.form.patchValue({ companyName: 'Custom Co', primaryColor: '#1e3a8a' });
    component.saveBranding();
    component.resetBranding();

    expect(brandingService.branding().presetId).toBe('monochrome');
    expect(component.previewLogo()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Branding reset to default monochrome theme.');
  });
});
