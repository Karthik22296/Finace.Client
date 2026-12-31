import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { UserResponse } from '../../../../api/models/user-response';
import { ToastService } from '../../../core/services/toast.service';
import { AuthService } from '../../../core/services/auth.service';
import { UsersSettingsComponent } from './users-settings.component';

function jsonBlob(payload: unknown): Blob {
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 60));
}

describe('UsersSettingsComponent', () => {
  const rootUrl = 'https://api.example.test';
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let authSpy: jasmine.SpyObj<AuthService>;
  let dialogSpy: jasmine.SpyObj<MatDialog>;
  let component: UsersSettingsComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<UsersSettingsComponent>>;

  const mockUsers: UserResponse[] = [
    {
      id: 'u-1',
      fullName: 'Karthik Owner',
      email: 'owner@finance.test',
      roles: ['Owner'],
      branchId: null,
      branchName: null,
      isActive: true
    },
    {
      id: 'u-2',
      fullName: 'Arun Kumar',
      email: 'arun@finance.test',
      roles: ['Agent'],
      branchId: 1,
      branchName: 'Madurai Main',
      isActive: true
    },
    {
      id: 'u-3',
      fullName: 'Priya Former',
      email: 'priya@finance.test',
      roles: ['Accountant'],
      branchId: 2,
      branchName: null,
      isActive: false
    }
  ];

  beforeEach(async () => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    authSpy = jasmine.createSpyObj<AuthService>('AuthService', ['hasAnyRole']);
    authSpy.hasAnyRole.and.returnValue(true);
    dialogSpy = jasmine.createSpyObj<MatDialog>('MatDialog', ['open']);

    await TestBed.configureTestingModule({
      imports: [UsersSettingsComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: authSpy },
        { provide: ToastService, useValue: toast },
        { provide: MatDialog, useValue: dialogSpy }
      ]
    }).overrideComponent(UsersSettingsComponent, {
      set: { providers: [{ provide: MatDialog, useValue: dialogSpy }] }
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(UsersSettingsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  it('loads users and branches, formats roles, and filters rows', async () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/users`).flush(mockUsers);
    http.expectOne(`${rootUrl}/api/branches`).flush(
      jsonBlob([
        { branchId: 1, branchName: 'Madurai Main', isActive: true },
        { branchId: 2, branchName: 'Salem West', isActive: true }
      ])
    );
    await flushAsync();

    expect(component.loading()).toBeFalse();
    expect(component.activeCount()).toBe(2);
    expect(component.inactiveCount()).toBe(1);

    const rows = component.staffRows();
    expect(rows[0].roleLabel).toBe('Owner');
    expect(rows[0].branchLabel).toBe('All Branches');
    expect(rows[1].roleLabel).toBe('Field Agent');
    expect(rows[1].initials).toBe('AK');
    expect(rows[2].branchLabel).toBe('Salem West');

    component.onRoleFilterChange('Agent');
    expect(component.filteredRows().map(r => r.id)).toEqual(['u-2']);

    component.onRoleFilterChange('all');
    component.searchTerm.set('priya');
    expect(component.filteredRows().map(r => r.id)).toEqual(['u-3']);
  });

  it('sets loadError when loading users fails', async () => {
    component.loadUsers();
    http.expectOne(`${rootUrl}/api/users`).flush(
      { errors: ['Access denied.'] },
      { status: 403, statusText: 'Forbidden' }
    );
    await flushAsync();

    expect(component.loading()).toBeFalse();
    expect(component.loadError()).toBe('Access denied.');
  });

  it('validates and creates a new staff account then reloads list', async () => {
    component.openCreateForm();
    component.userForm.patchValue({ fullName: 'Suresh', email: 'bad', password: '123', role: 'Agent' });
    component.saveUser();
    expect(toast.error).toHaveBeenCalledWith('Please complete name, email, password (min 6 chars), and role.');

    component.userForm.patchValue({
      fullName: 'Suresh Babu',
      email: 'suresh@finance.test',
      password: 'password123',
      role: 'Manager',
      branchId: 1
    });
    component.saveUser();

    const createReq = http.expectOne(`${rootUrl}/api/users`);
    expect(createReq.request.method).toBe('POST');
    expect(createReq.request.body).toEqual({
      fullName: 'Suresh Babu',
      email: 'suresh@finance.test',
      password: 'password123',
      role: 'Manager',
      branchId: 1
    });
    createReq.flush(jsonBlob({ message: 'User created successfully.' }));
    await flushAsync();

    http.expectOne(`${rootUrl}/api/users`).flush(mockUsers);
    expect(component.formOpen()).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Staff account "Suresh Babu" created.');
  });

  it('edits an existing staff member without requiring password or email', async () => {
    component.users.set([...mockUsers]);
    const row = component.staffRows()[1];
    component.openEditForm(row);
    expect(component.isEditing()).toBeTrue();
    expect(component.userForm.controls.email.disabled).toBeTrue();
    expect(component.userForm.controls.password.disabled).toBeTrue();

    component.userForm.patchValue({
      fullName: 'Arun Senior',
      role: 'Manager',
      branchId: 2,
      isActive: true
    });
    component.saveUser();

    const updateReq = http.expectOne(`${rootUrl}/api/users/u-2`);
    expect(updateReq.request.method).toBe('PUT');
    expect(updateReq.request.body).toEqual({
      fullName: 'Arun Senior',
      role: 'Manager',
      branchId: 2,
      isActive: true
    });
    updateReq.flush(jsonBlob({ message: 'User updated successfully.' }));
    await flushAsync();

    http.expectOne(`${rootUrl}/api/users`).flush(mockUsers);
    expect(component.formOpen()).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Staff account "Arun Senior" updated.');
  });

  it('confirms and deactivates an active user', async () => {
    component.users.set([...mockUsers]);
    const row = component.staffRows()[1];
    component.requestDeactivate(row.id);
    expect(component.confirmingDeactivateId()).toBe('u-2');

    component.confirmDeactivate(row);
    const req = http.expectOne(`${rootUrl}/api/users/u-2`);
    expect(req.request.method).toBe('DELETE');
    req.flush(jsonBlob(null));
    await flushAsync();

    expect(component.users()[1].isActive).toBeFalse();
    expect(component.confirmingDeactivateId()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Staff account "Arun Kumar" deactivated.');
  });

  it('restricts role options and hides privileged accounts for non-SuperAdmin owners', () => {
    authSpy.hasAnyRole.and.returnValue(false);
    const ownerFixture = TestBed.createComponent(UsersSettingsComponent);
    const ownerComponent = ownerFixture.componentInstance;

    expect(ownerComponent.isSuperAdmin()).toBeFalse();
    expect(ownerComponent.roleOptions().map(r => r.value)).toEqual(['Manager', 'Agent']);

    ownerComponent.users.set([
      { id: 'sa', fullName: 'SA', email: 'sa@test.com', roles: ['SuperAdmin'], isActive: true },
      { id: 'adm', fullName: 'Adm', email: 'adm@test.com', roles: ['Admin'], isActive: true },
      { id: 'own', fullName: 'Own', email: 'own@test.com', roles: ['Owner'], isActive: true },
      { id: 'mgr', fullName: 'Mgr', email: 'mgr@test.com', roles: ['Manager'], isActive: true },
      { id: 'agt', fullName: 'Agt', email: 'agt@test.com', roles: ['Agent'], isActive: true }
    ]);

    expect(ownerComponent.staffRows().map(r => r.id)).toEqual(['mgr', 'agt']);
  });

  it('opens reset password dialog and calls reset-password endpoint with success toast', async () => {
    const fakeRef = {
      afterClosed: () => of({ newPassword: 'newpassword123', reason: 'Locked out' })
    } as MatDialogRef<unknown>;
    dialogSpy.open.and.returnValue(fakeRef);

    component.users.set([...mockUsers]);
    const row = component.staffRows()[1];
    component.openResetPasswordDialog(row);

    const req = http.expectOne(`${rootUrl}/api/users/u-2/reset-password`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ newPassword: 'newpassword123', reason: 'Locked out' });
    req.flush({ message: 'Password reset successfully.' });
    await flushAsync();

    expect(component.resettingPasswordId()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Password reset successfully.');
  });

  it('shows error toast when staff password reset fails', async () => {
    const fakeRef = {
      afterClosed: () => of({ newPassword: 'newpassword123', reason: null })
    } as MatDialogRef<unknown>;
    dialogSpy.open.and.returnValue(fakeRef);

    component.users.set([...mockUsers]);
    const row = component.staffRows()[1];
    component.openResetPasswordDialog(row);

    const req = http.expectOne(`${rootUrl}/api/users/u-2/reset-password`);
    req.flush({ errors: ['Password too weak.'] }, { status: 400, statusText: 'Bad Request' });
    await flushAsync();

    expect(component.resettingPasswordId()).toBeNull();
    expect(toast.error).toHaveBeenCalledWith('Password too weak.');
  });

  it('skips reset password dialog when unauthorized or cancelled, and uses fallback success message', async () => {
    component.users.set([...mockUsers]);
    const row = component.staffRows()[1];

    authSpy.hasAnyRole.and.returnValue(false);
    const unauthorizedFixture = TestBed.createComponent(UsersSettingsComponent);
    unauthorizedFixture.componentInstance.openResetPasswordDialog(row);
    expect(dialogSpy.open).not.toHaveBeenCalled();

    authSpy.hasAnyRole.and.returnValue(true);
    dialogSpy.open.and.returnValue({ afterClosed: () => of(undefined) } as MatDialogRef<unknown>);
    component.openResetPasswordDialog(row);
    http.expectNone(`${rootUrl}/api/users/u-2/reset-password`);

    dialogSpy.open.and.returnValue({
      afterClosed: () => of({ newPassword: 'newpassword123', reason: null })
    } as MatDialogRef<unknown>);
    component.openResetPasswordDialog(row);
    const req = http.expectOne(`${rootUrl}/api/users/u-2/reset-password`);
    req.flush({});
    await flushAsync();

    expect(toast.success).toHaveBeenCalledWith('Password reset for "Arun Kumar".');
  });
});
