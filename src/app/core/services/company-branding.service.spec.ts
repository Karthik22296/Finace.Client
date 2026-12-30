import { TestBed } from '@angular/core/testing';
import {
  CompanyBrandingService,
  DEFAULT_BRANDING,
  isValidLogoUrl,
  sanitizeCodePrefix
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
    expect(isValidLogoUrl('')).toBeTrue();
    expect(isValidLogoUrl('   ')).toBeTrue();
    expect(isValidLogoUrl('data:image/png;base64,abc')).toBeTrue();
    expect(isValidLogoUrl('DATA:IMAGE/PNG;base64,abc')).toBeTrue();
    expect(isValidLogoUrl('https://cdn.example.com/logo.png')).toBeTrue();
    expect(isValidLogoUrl('http://cdn.example.com/logo.png')).toBeTrue();
    expect(isValidLogoUrl('HTTPS://cdn.example.com/logo.png')).toBeTrue();
    expect(isValidLogoUrl('/assets/logo.svg')).toBeTrue();
    expect(isValidLogoUrl('//evil.example.com/logo.png')).toBeFalse();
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

    // Keeps existing tagline when applying another preset and ignores unknown presets
    service.applyPreset('emerald');
    expect(service.branding().primaryColor).toBe('#065f46');
    expect(service.branding().tagline).toBe('Empowering Dreams. Enriching Lives.');

    service.applyPreset('does-not-exist');
    expect(service.branding().presetId).toBe('emerald');

    service.resetBranding();
    expect(service.branding()).toEqual(DEFAULT_BRANDING);
    expect(localStorage.getItem('finance_company_branding_v1')).toBeNull();
  });

  it('sanitizes invalid colors and unsafe logo URLs on save', () => {
    service.saveBranding({
      logoDataUrl: 'javascript:alert(1)',
      primaryColor: 'invalid',
      accentColor: '#abc',
      goldColor: 'none'
    });

    expect(service.branding().logoDataUrl).toBeNull();
    expect(service.branding().primaryColor).toBe(DEFAULT_BRANDING.primaryColor);
    expect(service.branding().accentColor).toBe(DEFAULT_BRANDING.accentColor);
    expect(service.branding().goldColor).toBe(DEFAULT_BRANDING.goldColor);

    service.saveBranding({ logoDataUrl: 'https://cdn.example.com/a.png' });
    service.saveBranding({ companyName: 'Retains Logo' });
    expect(service.branding().logoDataUrl).toBe('https://cdn.example.com/a.png');
    expect(service.branding().companyName).toBe('Retains Logo');
  });

  it('loads valid branding from localStorage and sanitizes invalid fields', () => {
    localStorage.setItem(
      'finance_company_branding_v1',
      JSON.stringify({
        companyName: 'Stored Co',
        tagline: 'Stored Tagline',
        logoDataUrl: 'https://cdn.example.com/stored.png',
        primaryColor: '#123456',
        accentColor: 'bad-hex',
        goldColor: '#abcdef',
        presetId: 'custom'
      })
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const loaded = TestBed.inject(CompanyBrandingService);
    expect(loaded.branding()).toEqual({
      companyName: 'Stored Co',
      tagline: 'Stored Tagline',
      logoDataUrl: 'https://cdn.example.com/stored.png',
      primaryColor: '#123456',
      accentColor: DEFAULT_BRANDING.accentColor,
      goldColor: '#abcdef',
      presetId: 'custom',
      customerPrefix: DEFAULT_BRANDING.customerPrefix,
      loanPrefix: DEFAULT_BRANDING.loanPrefix,
      collectionPrefix: DEFAULT_BRANDING.collectionPrefix
    });

    localStorage.setItem(
      'finance_company_branding_v1',
      JSON.stringify({
        companyName: 123,
        tagline: null,
        logoDataUrl: '//evil.example.com/x.png',
        presetId: 45
      })
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    const sanitized = TestBed.inject(CompanyBrandingService);
    expect(sanitized.branding()).toEqual(DEFAULT_BRANDING);
  });

  it('falls back to defaults when localStorage contains corrupt or non-object JSON', () => {
    localStorage.setItem('finance_company_branding_v1', '{invalid-json');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    expect(TestBed.inject(CompanyBrandingService).branding()).toEqual(DEFAULT_BRANDING);

    localStorage.setItem('finance_company_branding_v1', 'null');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    expect(TestBed.inject(CompanyBrandingService).branding()).toEqual(DEFAULT_BRANDING);
  });

  it('ignores localStorage write and remove errors cleanly', () => {
    spyOn(Storage.prototype, 'setItem').and.throwError('QuotaExceededError');
    spyOn(Storage.prototype, 'removeItem').and.throwError('SecurityError');

    expect(() => service.saveBranding({ companyName: 'Safe' })).not.toThrow();
    expect(() => service.resetBranding()).not.toThrow();
  });

  it('sanitizes and formats configurable ID prefixes', () => {
    expect(sanitizeCodePrefix('  kf- ', 'CUST')).toBe('KF');
    expect(sanitizeCodePrefix('bad prefix!', 'CUST')).toBe('CUST');
    expect(sanitizeCodePrefix(123, 'LN')).toBe('LN');

    expect(service.formatCustomerCode(0)).toBe('CUST-000');
    expect(service.formatCustomerCode(7)).toBe('CUST-007');
    expect(service.formatLoanNumber(1234)).toBe('LN-1234');
    expect(service.formatCollectionCode('99')).toBe('COL-99');

    service.saveBranding({
      customerPrefix: 'kf-',
      loanPrefix: 'kfl',
      collectionPrefix: 'rcpt'
    });
    expect(service.branding().customerPrefix).toBe('KF');
    expect(service.branding().loanPrefix).toBe('KFL');
    expect(service.branding().collectionPrefix).toBe('RCPT');
    expect(service.formatCustomerCode(42)).toBe('KF-042');
    expect(service.formatCustomerCode(null)).toBe('KF-000');
    expect(service.formatLoanNumber('S0001')).toBe('KFL-S0001');
    expect(service.formatCollectionCode(123456)).toBe('RCPT-123456');

    service.saveBranding({
      customerPrefix: '',
      loanPrefix: '   ',
      collectionPrefix: ''
    });
    expect(service.formatCustomerCode(42)).toBe('042');
    expect(service.formatCustomerCode(null)).toBe('000');
    expect(service.formatLoanNumber('1001')).toBe('1001');
    expect(service.formatCollectionCode(2026)).toBe('2026');
  });
});
