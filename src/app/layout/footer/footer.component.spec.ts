import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CompanyConfigService } from '../../core/services/company-config.service';
import { FooterComponent } from './footer.component';

describe('FooterComponent', () => {
  it('renders the current year with the default company name', () => {
    TestBed.configureTestingModule({
      imports: [FooterComponent],
      providers: [
        {
          provide: CompanyConfigService,
          useValue: { settings: signal(null).asReadonly() }
        }
      ]
    });
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const copy = host.querySelector('.footer-copy')?.textContent ?? '';
    expect(copy).toContain(String(new Date().getFullYear()));
    expect(copy).toContain('Daily Finance');
    expect(host.querySelector('.footer-trust')).toBeNull();
  });

  it('renders the configured company name when loaded', () => {
    TestBed.configureTestingModule({
      imports: [FooterComponent],
      providers: [
        {
          provide: CompanyConfigService,
          useValue: { settings: signal({ companyName: 'Kaveri Capital' }).asReadonly() }
        }
      ]
    });
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
    const copy = (fixture.nativeElement as HTMLElement).querySelector('.footer-copy')?.textContent ?? '';
    expect(copy).toContain('Kaveri Capital');
  });
});
