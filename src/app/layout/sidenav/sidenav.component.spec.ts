import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/services/auth.service';
import { SidenavComponent } from './sidenav.component';

describe('SidenavComponent', () => {
  let auth: { currentUser: jasmine.Spy; getRole: jasmine.Spy };

  beforeEach(() => {
    auth = {
      currentUser: jasmine.createSpy('currentUser').and.returnValue({ roles: [] }),
      getRole: jasmine.createSpy('getRole').and.returnValue(null)
    };
    TestBed.configureTestingModule({
      imports: [SidenavComponent],
      providers: [provideRouter([]), { provide: AuthService, useValue: auth }]
    });
  });

  it('shows the base navigation to collectors without management links', () => {
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Customers');
    expect(fixture.nativeElement.textContent).toContain('Loan Applications');
    expect(fixture.nativeElement.textContent).not.toContain('Verification');
    expect(fixture.nativeElement.textContent).not.toContain('Reports');
    expect(fixture.nativeElement.textContent).not.toContain('User Registration');
  });

  it('shows verification and reports links to managers', () => {
    auth.currentUser.and.returnValue({ roles: ['Manager'] });
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Verification');
    expect(fixture.nativeElement.textContent).toContain('Reports');
    expect(fixture.nativeElement.textContent).toContain('User Registration');
  });

  it('also allows management links when the primary role is Admin', () => {
    auth.currentUser.and.returnValue({ roles: [] });
    auth.getRole.and.returnValue('Admin');
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Verification');
    expect(fixture.nativeElement.textContent).toContain('Reports');
    expect(fixture.nativeElement.textContent).toContain('User Registration');
  });

  it('allows management navigation when roles are missing but the primary role is Admin', () => {
    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue('Admin');
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Verification');
    expect(fixture.nativeElement.textContent).toContain('Reports');
    expect(fixture.nativeElement.textContent).toContain('User Registration');
  });

  it('does not show user registration to Company Owners', () => {
    auth.currentUser.and.returnValue({ roles: ['Owner'] });
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('User Registration');
  });

  it('does not show user registration to Agents', () => {
    auth.currentUser.and.returnValue({ roles: ['Agent'] });
    const fixture = TestBed.createComponent(SidenavComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('User Registration');
  });

  it('emits navClick when a navigation item is selected', () => {
    const fixture = TestBed.createComponent(SidenavComponent);
    const emitted = jasmine.createSpy('navClick');
    fixture.componentInstance.navClick.subscribe(emitted);
    fixture.componentInstance.onNavClick();
    expect(emitted).toHaveBeenCalledTimes(1);
  });
});
