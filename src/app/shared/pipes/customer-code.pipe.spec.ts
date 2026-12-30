import { TestBed } from '@angular/core/testing';
import { CompanyBrandingService } from '../../core/services/company-branding.service';
import { CustomerCodePipe } from './customer-code.pipe';

describe('CustomerCodePipe', () => {
  let pipe: CustomerCodePipe;
  let branding: CompanyBrandingService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    branding = TestBed.inject(CompanyBrandingService);
    pipe = TestBed.runInInjectionContext(() => new CustomerCodePipe());
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('returns a placeholder for missing or zero ids', () => {
    expect(pipe.transform()).toBe('CUST-000');
    expect(pipe.transform(null)).toBe('CUST-000');
    expect(pipe.transform(0)).toBe('CUST-000');
  });

  it('pads ids to at least three digits', () => {
    expect(pipe.transform(7)).toBe('CUST-007');
    expect(pipe.transform(42)).toBe('CUST-042');
    expect(pipe.transform(1234)).toBe('CUST-1234');
  });

  it('uses the configured customer prefix from CompanyBrandingService', () => {
    branding.saveBranding({ customerPrefix: 'KF' });
    expect(pipe.transform(7)).toBe('KF-007');
    expect(pipe.transform(0)).toBe('KF-000');
  });
});
