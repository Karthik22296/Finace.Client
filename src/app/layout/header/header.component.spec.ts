import { signal } from '@angular/core';
import { fakeAsync, tick, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { of } from 'rxjs';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from '../../core/services/auth.service';
import { EntityDrawerService } from '../../core/services/entity-drawer.service';
import { CompanyConfigService } from '../../core/services/company-config.service';
import { CompanyBrandingService } from '../../core/services/company-branding.service';
import { BroadcastNotificationDialogComponent } from './broadcast-notification-dialog.component';
import { HeaderComponent } from './header.component';

describe('HeaderComponent', () => {
  let fixture: ReturnType<typeof TestBed.createComponent<HeaderComponent>>;
  let component: HeaderComponent;
  let http: HttpTestingController;
  let router: Router;
  let auth: jasmine.SpyObj<AuthService>;
  let snackBar: jasmine.SpyObj<MatSnackBar>;
  let settingsSignal: ReturnType<typeof signal<{ companyName: string } | null>>;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['currentUser', 'getRole', 'logout', 'hasAnyRole']);
    auth.currentUser.and.returnValue({ fullName: 'Session User', roles: ['Collector'], role: 'Collector' } as never);
    auth.getRole.and.returnValue('Collector');
    auth.hasAnyRole.and.returnValue(false);
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    settingsSignal = signal<{ companyName: string } | null>(null);

    TestBed.configureTestingModule({
      imports: [HeaderComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: AuthService, useValue: auth },
        { provide: CompanyConfigService, useValue: { settings: settingsSignal.asReadonly() } },
        { provide: MatSnackBar, useValue: snackBar }
      ]
    });
    TestBed.overrideComponent(HeaderComponent, { set: { template: '' } });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(HeaderComponent);
    component = fixture.componentInstance;
    (component as any).snackBar = snackBar;
  });

  afterEach(() => http.verify());

  function initialize(): void {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/config/branding`).flush({});
    http.expectOne(`${rootUrl}/api/users/profile`).flush({
      id: 4,
      fullName: 'Profile User',
      roles: ['Admin', 'Manager'],
      profilePhotoUrl: '/photo'
    });
    http.expectOne(`${rootUrl}/api/notifications`).flush([
      { id: 1, title: 'First', isRead: false },
      { id: 2, title: 'Second', isRead: true },
      { id: 3, title: 'Third', isRead: false }
    ]);
  }

  it('loads profile and notifications and calculates user display information', () => {
    initialize();

    expect(component.userName).toBe('Profile User');
    expect(component.userInitials).toBe('PU');
    expect(component.userRole).toBe('Administrator, Manager');
    expect(component.userAvatarUrl).toBe(`${rootUrl}/api/users/profile-photo/file?userId=4`);
    expect(component.unreadCount).toBe(2);
    expect(component.notifications).toHaveSize(3);
  });

  it('falls back to default or configured company name', () => {
    expect(component.companyName()).toBe('Daily Finance');
    settingsSignal.set({ companyName: 'Metro Finance' });
    expect(component.companyName()).toBe('Metro Finance');
  });

  it('uses AuthService.hasAnyRole for company setup access', () => {
    expect(component.canConfigureCompany).toBeFalse();
    auth.hasAnyRole.and.returnValue(true);
    expect(component.canConfigureCompany).toBeTrue();
  });

  it('falls back to session identity, role display name and User when details are missing', () => {
    component.userProfile = null;
    expect(component.userName).toBe('Session User');
    expect(component.userInitials).toBe('SU');
    expect(component.userRole).toBe('Collector');

    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue('Admin');
    expect(component.userName).toBe('Administrator');
    expect(component.userRole).toBe('Administrator');

    auth.getRole.and.returnValue(null);
    expect(component.userName).toBe('User');
    expect(component.userRole).toBe('User');
    expect(component.userAvatarUrl).toBeNull();
  });

  it('emits sidenav toggles and manages the profile modal', () => {
    const emitted = jasmine.createSpy('toggle');
    component.toggleSidenav.subscribe(emitted);
    component.onToggleSidenav();
    expect(emitted).toHaveBeenCalledTimes(1);

    component.onViewProfile();
    expect(component.showProfileModal).toBeTrue();
    component.closeProfileModal();
    expect(component.showProfileModal).toBeFalse();
  });

  it('shows the search overlay and closes it only when focus leaves its container', () => {
    const container = document.createElement('div');
    const child = document.createElement('button');
    container.appendChild(child);
    component.onSearchFocus();
    expect(component.showSearchOverlay).toBeTrue();

    component.onSearchContainerFocusOut({
      currentTarget: container,
      relatedTarget: child
    } as unknown as FocusEvent);
    expect(component.showSearchOverlay).toBeTrue();

    component.onSearchContainerFocusOut({
      currentTarget: container,
      relatedTarget: document.createElement('button')
    } as unknown as FocusEvent);
    expect(component.showSearchOverlay).toBeFalse();
  });

  it('navigates to customers, loans, and collections and ignores missing identifiers', () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    const entityDrawer = TestBed.inject(EntityDrawerService);
    const openCustomerSpy = spyOn(entityDrawer, 'openCustomer');
    const openLoanSpy = spyOn(entityDrawer, 'openLoan');
    component.searchQuery = 'alice';
    component.showSearchOverlay = true;
    component.navigateToCustomer(undefined);
    expect(openCustomerSpy).not.toHaveBeenCalled();

    component.navigateToCustomer(18);
    expect(openCustomerSpy).toHaveBeenCalledWith(18);
    expect(component.searchQuery).toBe('');
    expect(component.showSearchOverlay).toBeFalse();

    component.searchQuery = 'loan';
    component.showSearchOverlay = true;
    component.navigateToLoan(22);
    expect(openLoanSpy).toHaveBeenCalledWith(22);
    expect(component.searchQuery).toBe('');
    expect(component.showSearchOverlay).toBeFalse();

    component.searchQuery = 'RCPT-1';
    component.showSearchOverlay = true;
    component.navigateToCollections();
    expect(navigate).toHaveBeenCalledWith(['/collections/verify']);
    expect(component.searchQuery).toBe('');
    expect(component.showSearchOverlay).toBeFalse();
  });

  it('closes search overlay on Escape and focuses search input on Ctrl+K / Cmd+K', () => {
    const input = document.createElement('input');
    const focusSpy = spyOn(input, 'focus');
    const selectSpy = spyOn(input, 'select');
    const blurSpy = spyOn(input, 'blur');
    spyOn(component as unknown as { searchInput: () => { nativeElement: HTMLInputElement } }, 'searchInput')
      .and.returnValue({ nativeElement: input });

    const ctrlK = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, cancelable: true });
    component.onGlobalKeydown(ctrlK);
    expect(ctrlK.defaultPrevented).toBeTrue();
    expect(focusSpy).toHaveBeenCalledTimes(1);
    expect(selectSpy).toHaveBeenCalledTimes(1);
    expect(component.showSearchOverlay).toBeTrue();

    component.onGlobalKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.showSearchOverlay).toBeFalse();
    expect(blurSpy).toHaveBeenCalledTimes(1);
  });

  it('debounces global search and skips queries shorter than two characters', fakeAsync(() => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/config/branding`).flush({});
    http.expectOne(`${rootUrl}/api/users/profile`).flush(null);
    http.expectOne(`${rootUrl}/api/notifications`).flush([]);

    component.searchQuery = 'a';
    component.onSearchInput();
    tick(350);
    http.expectNone(request => request.url === `${rootUrl}/api/search`);
    expect(component.searchResults).toBeNull();
    expect(component.isSearching).toBeFalse();

    component.searchQuery = 'customer';
    component.onSearchInput();
    tick(300);
    const request = http.expectOne(req => req.url === `${rootUrl}/api/search` && req.params.get('q') === 'customer');
    request.flush({ customers: [{ id: 1 }] });
    expect(component.searchResults).toEqual({ customers: [{ id: 1 }] } as never);
    expect(component.isSearching).toBeFalse();
  }));

  it('marks one notification read and decrements the unread count', () => {
    initialize();
    const event = { stopPropagation: jasmine.createSpy('stopPropagation') } as unknown as MouseEvent;
    const notification = component.notifications[0];
    component.onMarkRead(notification, event);
    expect(event.stopPropagation).toHaveBeenCalled();

    const request = http.expectOne(`${rootUrl}/api/notifications/1/read`);
    expect(request.request.method).toBe('PUT');
    request.flush(new Blob(['']));

    expect(component.notifications[0].isRead).toBeTrue();
    expect(component.unreadCount).toBe(1);
    expect(snackBar.open).toHaveBeenCalledWith('Marked as read', 'Close', { duration: 2000 });
  });

  it('ignores notification rows without identifiers', () => {
    initialize();
    component.onMarkRead({ isRead: false } as never, {
      stopPropagation: jasmine.createSpy('stopPropagation')
    } as unknown as MouseEvent);
    http.expectNone(request => request.url.includes('/read'));
    expect(component.unreadCount).toBe(2);
  });

  it('marks all notifications read', () => {
    initialize();
    component.onMarkAllRead();
    const request = http.expectOne(`${rootUrl}/api/notifications/mark-all-read`);
    expect(request.request.method).toBe('POST');
    request.flush(new Blob(['']));

    expect(component.notifications.every(item => item.isRead)).toBeTrue();
    expect(component.unreadCount).toBe(0);
    expect(snackBar.open).toHaveBeenCalledWith('All notifications marked as read', 'Close', { duration: 2000 });
  });

  it('uploads a profile photo and handles an empty file selection', () => {
    initialize();
    component.onUploadPhoto({ target: { files: [] } } as unknown as Event);
    http.expectNone(request => request.url === `${rootUrl}/api/users/profile-photo`);

    const file = new File(['photo'], 'avatar.png', { type: 'image/png' });
    component.onUploadPhoto({ target: { files: [file] } } as unknown as Event);
    const request = http.expectOne(`${rootUrl}/api/users/profile-photo`);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.get('file')).toBe(file);
    request.flush({ photoUrl: '/new-photo' });

    expect(component.userProfile?.profilePhotoUrl).toBe('/new-photo');
    expect(snackBar.open).toHaveBeenCalledWith('Profile photo updated!', 'Close', { duration: 3000 });
  });

  it('delegates logout to the authentication service', () => {
    component.logout();
    expect(auth.logout).toHaveBeenCalledTimes(1);
  });
  it('handles missing profile and notification response bodies', () => {
    const log = spyOn(console, 'error');
    component.loadUserProfile();
    http.expectOne(`${rootUrl}/api/users/profile`).flush(null);
    component.loadNotifications();
    http.expectOne(`${rootUrl}/api/notifications`).flush(null);

    expect(component.userProfile).toBeNull();
    expect(component.notifications).toEqual([]);
    expect(component.unreadCount).toBe(0);
    expect(log).not.toHaveBeenCalled();
  });

  it('logs profile and notification endpoint failures', () => {
    const log = spyOn(console, 'error');
    component.loadUserProfile();
    http.expectOne(`${rootUrl}/api/users/profile`).flush({}, { status: 500, statusText: 'Server Error' });
    component.loadNotifications();
    http.expectOne(`${rootUrl}/api/notifications`).flush([], { status: 500, statusText: 'Server Error' });

    expect(log).toHaveBeenCalledTimes(2);
  });

  it('clears searching state after a global-search network error', fakeAsync(() => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/config/branding`).flush({});
    http.expectOne(`${rootUrl}/api/users/profile`).flush(null);
    http.expectOne(`${rootUrl}/api/notifications`).flush([]);

    component.searchQuery = 'customer';
    component.onSearchInput();
    tick(300);
    http.expectOne(req => req.url === `${rootUrl}/api/search`).flush({}, {
      status: 500,
      statusText: 'Server Error'
    });

    expect(component.isSearching).toBeFalse();
  }));

  it('handles a missing search response body and keeps the results empty', fakeAsync(() => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/config/branding`).flush({});
    http.expectOne(`${rootUrl}/api/users/profile`).flush(null);
    http.expectOne(`${rootUrl}/api/notifications`).flush([]);

    component.searchQuery = 'loans';
    component.onSearchInput();
    tick(300);
    http.expectOne(req => req.url === `${rootUrl}/api/search`).flush(null);

    expect(component.searchResults).toBeNull();
    expect(component.isSearching).toBeFalse();
  }));

  it('handles photo upload failures and a success response when no profile is loaded', () => {
    component.userProfile = null;
    component.onUploadPhoto({ target: { files: [new File(['photo'], 'avatar.png')] } } as unknown as Event);
    http.expectOne(`${rootUrl}/api/users/profile-photo`).flush({ photoUrl: '/photo' });
    expect(snackBar.open).toHaveBeenCalledWith('Uploading photo...', '', { duration: 2000 });
    expect(snackBar.open).not.toHaveBeenCalledWith('Profile photo updated!', 'Close', { duration: 3000 });

    component.onUploadPhoto({ target: { files: [new File(['photo'], 'avatar.png')] } } as unknown as Event);
    http.expectOne(`${rootUrl}/api/users/profile-photo`).flush({}, {
      status: 500,
      statusText: 'Server Error'
    });
    expect(snackBar.open).toHaveBeenCalledWith('Failed to upload photo', 'Close', { duration: 3000 });
  });

  it('closes the search overlay when focus leaves the container without a related target', () => {
    const container = document.createElement('div');
    component.onSearchFocus();
    component.onSearchContainerFocusOut({
      currentTarget: container,
      relatedTarget: null
    } as unknown as FocusEvent);
    expect(component.showSearchOverlay).toBeFalse();
  });

  it('ignores navigation to a loan when the search result has no ID', () => {
    const navigate = spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    component.searchQuery = 'LN-unknown';
    component.navigateToLoan(undefined);
    expect(navigate).not.toHaveBeenCalled();
    expect(component.searchQuery).toBe('LN-unknown');
  });


  it('uses the non-admin role name when profile and session names are absent', () => {
    component.userProfile = null;
    auth.currentUser.and.returnValue({ roles: ['Manager'], role: 'Manager' } as never);
    auth.getRole.and.returnValue('Manager');
    expect(component.userName).toBe('Manager');

    auth.currentUser.and.returnValue(null);
    auth.getRole.and.returnValue(null);
    expect(component.userName).toBe('User');
  });


  it('closes the profile modal on Escape and ignores other keys', () => {
    component.showProfileModal = true;
    component.onProfileBackdropKeydown(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(component.showProfileModal).toBeTrue();

    component.onProfileBackdropKeydown(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(component.showProfileModal).toBeFalse();
  });

  it('allows navigation keys to bubble and stops other keys inside menu containers', () => {
    const escape = new KeyboardEvent('keydown', { key: 'Escape' });
    const escapeStop = spyOn(escape, 'stopPropagation');
    component.onMenuContainerKeydown(escape);
    expect(escapeStop).not.toHaveBeenCalled();

    const regular = new KeyboardEvent('keydown', { key: 'a' });
    const regularStop = spyOn(regular, 'stopPropagation');
    component.onMenuContainerKeydown(regular);
    expect(regularStop).toHaveBeenCalledTimes(1);
  });

  it('uses AuthService.hasAnyRole for broadcast notification permission', () => {
    expect(component.canManageCollectionsAndReports).toBeFalse();
    auth.hasAnyRole.and.returnValue(true);
    expect(component.canManageCollectionsAndReports).toBeTrue();
  });

  it('opens the broadcast dialog and reloads notifications when sent', () => {
    const dialog = (component as unknown as { dialog: MatDialog }).dialog;
    const openSpy = spyOn(dialog, 'open').and.returnValue({
      afterClosed: () => of(true)
    } as never);
    const event = { stopPropagation: jasmine.createSpy('stopPropagation') } as unknown as MouseEvent;

    component.onOpenBroadcastDialog(event);

    expect(event.stopPropagation).toHaveBeenCalled();
    expect(openSpy).toHaveBeenCalledWith(BroadcastNotificationDialogComponent, {
      width: '480px',
      maxWidth: 'calc(100vw - 24px)'
    });
    http.expectOne(`${rootUrl}/api/notifications`).flush([{ id: '10', title: 'Broadcast', isRead: false }]);
    expect(snackBar.open).toHaveBeenCalledWith('Notification sent', 'Close', { duration: 2500 });
  });

  it('toggles change password form and resets state when closing profile modal', () => {
    component.onViewProfile();
    expect(component.showPasswordForm()).toBeFalse();

    component.togglePasswordForm();
    expect(component.showPasswordForm()).toBeTrue();
    component.passwordForm.setValue({
      currentPassword: 'oldPassword',
      newPassword: 'newPassword1',
      confirmPassword: 'newPassword1'
    });
    component.passwordSuccess.set('Done');

    component.closeProfileModal();
    expect(component.showProfileModal).toBeFalse();
    expect(component.showPasswordForm()).toBeFalse();
    expect(component.passwordSuccess()).toBe('');
    expect(component.passwordForm.getRawValue()).toEqual({
      currentPassword: '',
      newPassword: '',
      confirmPassword: ''
    });
  });

  it('validates change password rules including minimum length and confirmation match', () => {
    component.passwordForm.setValue({
      currentPassword: 'old',
      newPassword: '123',
      confirmPassword: '456'
    });

    expect(component.passwordForm.controls.newPassword.hasError('minlength')).toBeTrue();
    expect(component.passwordForm.hasError('passwordMismatch')).toBeTrue();
    component.submitPasswordChange();
    http.expectNone(`${rootUrl}/api/auth/change-password`);
  });

  it('submits change password successfully and resets the form', () => {
    component.passwordForm.setValue({
      currentPassword: 'OldPassword1!',
      newPassword: 'NewPassword2!',
      confirmPassword: 'NewPassword2!'
    });

    component.submitPasswordChange();
    expect(component.isChangingPassword()).toBeTrue();

    const req = http.expectOne(`${rootUrl}/api/auth/change-password`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      currentPassword: 'OldPassword1!',
      newPassword: 'NewPassword2!'
    });
    req.flush(new Blob([JSON.stringify({ message: 'Password changed successfully.' })], { type: 'application/json' }));

    expect(component.isChangingPassword()).toBeFalse();
    expect(component.passwordSuccess()).toBe('Password changed successfully.');
    expect(component.passwordError()).toBe('');
    expect(component.passwordForm.getRawValue()).toEqual({
      currentPassword: '',
      newPassword: '',
      confirmPassword: ''
    });
  });

  it('surfaces backend error messages when change password fails', async () => {
    component.passwordForm.setValue({
      currentPassword: 'WrongPassword1!',
      newPassword: 'NewPassword2!',
      confirmPassword: 'NewPassword2!'
    });

    component.submitPasswordChange();
    const req = http.expectOne(`${rootUrl}/api/auth/change-password`);
    req.flush(
      new Blob([JSON.stringify({ errors: ['Incorrect password.'] })], { type: 'application/json' }),
      { status: 400, statusText: 'Bad Request' }
    );

    await Promise.resolve();
    await new Promise(resolve => setTimeout(resolve, 60));

    expect(component.isChangingPassword()).toBeFalse();
    expect(component.passwordError()).toBe('Incorrect password.');
  });

  it('prefers configured branding logo and name over fallback company settings', () => {
    const branding = TestBed.inject(CompanyBrandingService);
    branding.resetBranding();
    expect(component.companyLogo()).toBeNull();

    branding.saveBranding({
      companyName: 'Karpagam Finance',
      logoDataUrl: 'https://cdn.example.com/logo.png'
    });
    http.expectOne(`${rootUrl}/api/config/branding`).flush({});
    expect(component.companyLogo()).toBe('https://cdn.example.com/logo.png');
    expect(component.companyName()).toBe('Karpagam Finance');
    branding.resetBranding();
  });

});
