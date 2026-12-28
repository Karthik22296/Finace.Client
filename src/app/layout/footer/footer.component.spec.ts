import { TestBed } from '@angular/core/testing';
import { FooterComponent } from './footer.component';

describe('FooterComponent', () => {
  it('renders the current year and trust statements', () => {
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('.footer-copy')?.textContent).toContain(String(new Date().getFullYear()));
    expect(host.querySelector('.footer-trust')?.textContent).toContain('Secure');
    expect(host.querySelector('.footer-trust')?.textContent).toContain('Reliable');
    expect(host.querySelector('.footer-trust')?.textContent).toContain('Built for What Matters');
  });
});
