import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { FeatureFlagsService } from '../../core/services/feature-flags.service';
import { SidenavComponent } from './sidenav.component';

describe('SidenavComponent', () => {
  let activeRoles: string[];
  let auth: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    activeRoles = [];
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['hasAnyRole']);
    auth.hasAnyRole.and.callFake((allowed: readonly string[]) =>
      allowed.some(role => activeRoles.some(current => current.toLowerCase() === role.toLowerCase()))
    );
    const featureFlags = {
      enableRouteCover: signal(true).asReadonly(),
      enableEodHandover: signal(true).asReadonly()
    };
    TestBed.configureTestingModule({
      imports: [SidenavComponent],
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: auth },
        { provide: FeatureFlagsService, useValue: featureFlags }
      ]
    });
  });

  it('shows the base navigation without management links or watermark', () => {
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Customers');
    expect(text).toContain('Loans');
    expect(text).not.toContain('Loan Applications');
    expect(text).not.toContain('Verification');
    expect(text).not.toContain('Reports');
    expect(text).not.toContain('Setup');
    expect(text).not.toContain('People · Progress · Possibilities');
    expect(text).not.toContain('A Better Tomorrow');
  });

  it('shows verification and reports links to managers without setup', () => {
    activeRoles = ['Manager'];
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Verification');
    expect(text).toContain('Reports');
    expect(text).not.toContain('Setup');
  });

  it('shows setup link to owners and admins', () => {
    activeRoles = ['Owner'];
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Verification');
    expect(text).toContain('Reports');
    expect(text).toContain('Setup');
  });

  it('emits navClick when a navigation item is selected', () => {
    const fixture = TestBed.createComponent(SidenavComponent);
    const emitted = jasmine.createSpy('navClick');
    fixture.componentInstance.navClick.subscribe(emitted);
    fixture.componentInstance.onNavClick();
    expect(emitted).toHaveBeenCalledTimes(1);
  });
});
