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
    const emerald = BRAND_THEME_PRESETS.find(p => p.id === 'emerald')!;
    component.onPresetClick(karpagam);
    expect(component.form.controls.tagline.value).toBe(karpagam.sampleTagline);

    // Preserves existing custom tagline when switching presets
    component.onPresetClick(emerald);
    expect(component.form.controls.tagline.value).toBe(karpagam.sampleTagline);

    component.form.patchValue({ companyName: 'Karpagam Finance', logoUrl: 'https://cdn.example.com/logo.png' });
    component.saveBranding();

    expect(brandingService.branding().primaryColor).toBe('#065f46');
    expect(brandingService.branding().accentColor).toBe('#0d9488');
    expect(brandingService.branding().companyName).toBe('Karpagam Finance');
    expect(toast.success).toHaveBeenCalledWith('Company branding & theme applied.');
  });

  it('updates live preview signals when form values change', () => {
    expect(component.previewCompanyName()).toBe('Daily Finance');
    component.form.controls.companyName.setValue('My Brand');
    component.form.controls.tagline.setValue('Fast Finance');
    expect(component.previewCompanyName()).toBe('My Brand');
    expect(component.previewTagline()).toBe('Fast Finance');

    component.form.controls.primaryColor.setValue('#123456');
    component.onColorInput('accentColor', { target: { value: '#654321' } } as unknown as Event);
    expect(component.selectedPresetId()).toBe('custom');
    expect(component.previewPrimary()).toBe('#123456');
    expect(component.previewAccent()).toBe('#654321');
  });

  it('validates hex colors and rejects unsafe logo URLs', () => {
    component.form.controls.primaryColor.setValue('not-a-hex');
    component.saveBranding();
    expect(toast.error).toHaveBeenCalled();

    component.form.controls.primaryColor.setValue('#0b2545');
    component.form.controls.logoUrl.setValue('   ');
    component.onLogoUrlBlur();
    expect(component.uploadError()).toBe('');

    component.form.controls.logoUrl.setValue('javascript:alert(1)');
    component.onLogoUrlBlur();
    expect(component.uploadError()).toContain('Logo URL must start with');

    component.saveBranding();
    expect(component.uploadError()).toBe('Invalid logo URL.');

    component.form.controls.logoUrl.setValue('https://cdn.example.com/valid.png');
    component.onLogoUrlBlur();
    expect(component.uploadError()).toBe('');
    expect(component.previewLogo()).toBe('https://cdn.example.com/valid.png');

    component.removeLogo();
    expect(component.previewLogo()).toBeNull();
    expect(component.form.controls.logoUrl.value).toBe('');
    expect(component.uploadError()).toBe('');
  });

  it('validates uploaded logo files and reads valid images into preview', () => {
    // No file selected
    const emptyInput = { files: [], value: 'x' } as unknown as HTMLInputElement;
    component.onLogoFileSelected({ target: emptyInput } as unknown as Event);
    expect(component.uploadError()).toBe('');

    // Non-image rejected
    const badTypeInput = {
      files: [new File(['hello'], 'doc.txt', { type: 'text/plain' })],
      value: 'doc.txt'
    } as unknown as HTMLInputElement;
    component.onLogoFileSelected({ target: badTypeInput } as unknown as Event);
    expect(component.uploadError()).toContain('Please select an image file');
    expect(badTypeInput.value).toBe('');

    // Oversized image rejected
    const bigBlob = new Blob([new Uint8Array(1.5 * 1024 * 1024 + 1)], { type: 'image/png' });
    const bigInput = {
      files: [new File([bigBlob], 'big.png', { type: 'image/png' })],
      value: 'big.png'
    } as unknown as HTMLInputElement;
    component.onLogoFileSelected({ target: bigInput } as unknown as Event);
    expect(component.uploadError()).toContain('1.5 MB or smaller');
    expect(bigInput.value).toBe('');

    // Valid image read via FileReader
    const fakeReader: {
      result: string | ArrayBuffer | null;
      onload: (() => void) | null;
      onerror: (() => void) | null;
      readAsDataURL: jasmine.Spy;
    } = {
      result: 'data:image/png;base64,ZmFrZQ==',
      onload: null,
      onerror: null,
      readAsDataURL: jasmine.createSpy('readAsDataURL')
    };
    spyOn(window, 'FileReader').and.returnValue(fakeReader as unknown as FileReader);
    const validInput = {
      files: [new File(['png'], 'logo.png', { type: 'image/png' })],
      value: 'logo.png'
    } as unknown as HTMLInputElement;
    component.form.controls.logoUrl.setValue('https://old.example.com/logo.png');

    component.onLogoFileSelected({ target: validInput } as unknown as Event);
    fakeReader.onload?.();
    expect(component.previewLogo()).toBe('data:image/png;base64,ZmFrZQ==');
    expect(component.form.controls.logoUrl.value).toBe('');

    fakeReader.onerror?.();
    expect(component.uploadError()).toBe('Unable to read the selected image file.');
  });

  it('initializes logoUrl field when stored logo is an external URL', () => {
    brandingService.saveBranding({ logoDataUrl: 'https://cdn.example.com/existing.png' });
    const secondFixture = TestBed.createComponent(BrandingSettingsComponent);
    expect(secondFixture.componentInstance.form.controls.logoUrl.value).toBe('https://cdn.example.com/existing.png');
  });

  it('renders an associated label for the hidden file input', () => {
    const fixture = TestBed.createComponent(BrandingSettingsComponent);
    fixture.detectChanges();
    const input = fixture.nativeElement.querySelector('#company-logo-file-input') as HTMLInputElement | null;
    const label = fixture.nativeElement.querySelector('label[for="company-logo-file-input"]') as HTMLLabelElement | null;
    expect(input).not.toBeNull();
    expect(label).not.toBeNull();
  });

  it('resets branding back to default monochrome', () => {
    component.form.patchValue({ companyName: 'Custom Co', primaryColor: '#1e3a8a' });
    component.saveBranding();
    component.resetBranding();

    expect(brandingService.branding().presetId).toBe('monochrome');
    expect(component.previewLogo()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Branding reset to default monochrome theme.');
  });

  it('saves and validates custom ID prefixes', () => {
    component.form.patchValue({
      customerPrefix: 'kf',
      loanPrefix: 'kfl',
      collectionPrefix: 'rcpt'
    });
    component.saveBranding();

    expect(brandingService.branding().customerPrefix).toBe('KF');
    expect(brandingService.branding().loanPrefix).toBe('KFL');
    expect(brandingService.branding().collectionPrefix).toBe('RCPT');

    component.form.controls.customerPrefix.setValue('bad prefix!');
    expect(component.form.controls.customerPrefix.invalid).toBeTrue();

    component.form.patchValue({
      customerPrefix: '',
      loanPrefix: '',
      collectionPrefix: ''
    });
    expect(component.form.valid).toBeTrue();
    component.saveBranding();
    expect(brandingService.branding().customerPrefix).toBe('');
    expect(brandingService.branding().loanPrefix).toBe('');
    expect(brandingService.branding().collectionPrefix).toBe('');
  });
});
