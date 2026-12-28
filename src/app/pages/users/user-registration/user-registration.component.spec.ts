import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { AuthService } from '../../../core/services/auth.service';
import { UserRegistrationComponent } from './user-registration.component';

describe('UserRegistrationComponent', () => {
  let fixture: ComponentFixture<UserRegistrationComponent>;
  let http: HttpTestingController;
  let auth: jasmine.SpyObj<AuthService>;
  const rootUrl = 'https://api.example.test';

  function render(roles: string[], branchId: number | null = null): void {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['getRole', 'register'], {
      currentUser: signal({ role: roles[0] ?? '', roles, branchId })
    });
    auth.getRole.and.returnValue(roles[0] ?? null);
    auth.register.and.returnValue(of(true));
    TestBed.configureTestingModule({
      imports: [UserRegistrationComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth }
      ]
    });
    fixture = TestBed.createComponent(UserRegistrationComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  }

  afterEach(() => {
    http?.verify();
  });

  it('offers Owner and Manager roles to the platform Admin', () => {
    render(['Admin']);
    expect(fixture.componentInstance.availableRoles).toEqual(['Owner', 'Manager']);
    expect(fixture.componentInstance.selectedRole).toBe('Owner');
    http.expectNone(`${rootUrl}/api/branches`);
  });

  it('loads branches when Admin selects Manager registration', () => {
    render(['Admin']);
    fixture.componentInstance.form.controls.role.setValue('Manager');
    const request = http.expectOne(`${rootUrl}/api/branches`);
    request.flush([{ branchId: 3, branchName: 'Central', place: 'Town', isActive: true }]);
    fixture.detectChanges();
    expect(fixture.componentInstance.needsBranchSelection).toBeTrue();
    expect(fixture.componentInstance.branches.length).toBe(1);
  });

  it('restricts Managers to Agent registration and uses their assigned branch', () => {
    render(['Manager'], 7);
    expect(fixture.componentInstance.availableRoles).toEqual(['Agent']);
    expect(fixture.componentInstance.selectedRole).toBe('Agent');
    expect(fixture.componentInstance.isManager).toBeTrue();
    http.expectNone(`${rootUrl}/api/branches`);
  });

  it('does not offer registration options to an Agent', () => {
    render(['Agent']);
    expect(fixture.componentInstance.availableRoles).toEqual([]);
    expect(fixture.componentInstance.form.invalid).toBeTrue();
    http.expectNone(`${rootUrl}/api/branches`);
  });

  it('creates an Agent in the Manager assigned branch', () => {
    render(['Manager'], 7);
    const component = fixture.componentInstance;
    component.form.controls.fullName.setValue('Field Agent');
    component.form.controls.email.setValue('agent@example.test');
    component.form.controls.password.setValue('password123');

    component.submit();

    expect(auth.register).toHaveBeenCalledWith(jasmine.objectContaining({
      role: 'Agent',
      branchId: 7,
      email: 'agent@example.test'
    }));
    expect(component.success).toContain('Agent account created');
  });

  it('creates an Owner without assigning a branch', () => {
    render(['Admin']);
    const component = fixture.componentInstance;
    component.form.controls.fullName.setValue('Company Owner');
    component.form.controls.email.setValue('owner@example.test');
    component.form.controls.password.setValue('password123');

    component.submit();

    expect(auth.register).toHaveBeenCalledWith(jasmine.objectContaining({
      role: 'Owner',
      branchId: null
    }));
  });

  it('includes the selected branch when an Admin creates a Manager', () => {
    render(['Admin']);
    const component = fixture.componentInstance;
    component.form.controls.role.setValue('Manager');
    http.expectOne(`${rootUrl}/api/branches`).flush([
      { branchId: 3, branchName: 'Central', place: 'Town', isActive: true }
    ]);
    component.form.controls.fullName.setValue('Branch Manager');
    component.form.controls.email.setValue('manager@example.test');
    component.form.controls.password.setValue('password123');
    component.form.controls.branchId.setValue(3);

    component.submit();

    expect(auth.register).toHaveBeenCalledWith(jasmine.objectContaining({
      role: 'Manager',
      branchId: 3
    }));
  });
});
