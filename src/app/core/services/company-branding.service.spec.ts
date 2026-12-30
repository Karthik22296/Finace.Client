import { TestBed } from '@angular/core/testing';
import {
  CompanyBrandingService,
  DEFAULT_BRANDING,
  isValidLogoUrl
} from './company-branding.service';

describe('CompanyBrandingService', () => {
  let service: CompanyBrandingService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    service = TestBed.inject(CompanyBrandingService);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('validates allowed logo URLs', () => {
    expect(isValidLogoUrl(null)).toBeTrue();
    expect(isValidLogoUrl('data:image/png;base64,abc')).toBeTrue();
    expect(isValidLogoUrl('https://cdn.example.com/logo.png')).toBeTrue();
    expect(isValidLogoUrl('/assets/logo.svg')).toBeTrue();
    expect(isValidLogoUrl('javascript:alert(1)')).toBeFalse();
  });

  it('saves branding, applies CSS variables, and persists to localStorage', () => {
    service.saveBranding({
      companyName: 'Karpagam Finance',
      tagline: 'Empowering Dreams. Enriching Lives.',
      logoDataUrl: 'data:image/png;base64,xyz',
      primaryColor: '#0b2545',
      accentColor: '#2e7d32',
      goldColor: '#c59b27',
      presetId: 'karpagam'
    });
    TestBed.flushEffects();

    expect(service.branding().companyName).toBe('Karpagam Finance');
    expect(document.documentElement.style.getPropertyValue('--color-primary')).toBe('#0b2545');
    expect(document.documentElement.style.getPropertyValue('--color-brand-accent')).toBe('#2e7d32');
    expect(localStorage.getItem('finance_company_branding_v1')).toContain('Karpagam Finance');
  });

  it('applies presets and resets cleanly back to default monochrome', () => {
    service.applyPreset('karpagam');
    expect(service.branding().primaryColor).toBe('#0b2545');
    expect(service.branding().presetId).toBe('karpagam');
    expect(service.branding().tagline).toBe('Empowering Dreams. Enriching Lives.');

    service.resetBranding();
    expect(service.branding()).toEqual(DEFAULT_BRANDING);
    expect(localStorage.getItem('finance_company_branding_v1')).toBeNull();
  });
});
