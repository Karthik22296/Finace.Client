import {
  Component,
  ElementRef,
  EventEmitter,
  OnInit,
  Output,
  inject,
  input,
  computed,
  signal,
  viewChild,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  DestroyRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  AbstractControl,
  FormBuilder,
  FormsModule,
  ReactiveFormsModule,
  ValidationErrors,
  Validators
} from '@angular/forms';
import { Router } from '@angular/router';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatBadgeModule } from '@angular/material/badge';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, Subscription, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap } from 'rxjs/operators';
import { ApiConfiguration } from '../../../api/api-configuration';
import { authChangePassword } from '../../../api/fn/auth/auth-change-password';
import { searchGlobalSearch } from '../../../api/fn/search/search-global-search';
import { notificationGetNotifications } from '../../../api/fn/notification/notification-get-notifications';
import { notificationMarkAsRead } from '../../../api/fn/notification/notification-mark-as-read';
import { notificationMarkAllAsRead } from '../../../api/fn/notification/notification-mark-all-as-read';
import { userGetProfile } from '../../../api/fn/user/user-get-profile';
import { userUploadProfilePhoto } from '../../../api/fn/user/user-upload-profile-photo';
import { GlobalSearchResultDto, NotificationDto, UserResponse } from '../../../api/models';
import { AuthService } from '../../core/services/auth.service';
import { CompanyConfigService } from '../../core/services/company-config.service';
import { EntityDrawerService } from '../../core/services/entity-drawer.service';
import {
  CONFIGURE_COMPANY_ROLES,
  MANAGE_COLLECTIONS_AND_REPORTS_ROLES,
  formatRoleLabel
} from '../../core/constants/roles';
import { BroadcastNotificationDialogComponent } from './broadcast-notification-dialog.component';

function passwordsMatchValidator(control: AbstractControl): ValidationErrors | null {
  const newPassword = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;
  if (!confirmPassword) return null;
  return newPassword === confirmPassword ? null : { passwordMismatch: true };
}

@Component({
  selector: 'app-header',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatBadgeModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSnackBarModule
  ],
  templateUrl: './header.component.html',
  styleUrl: './header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:keydown)': 'onGlobalKeydown($event)'
  }
})
export class HeaderComponent implements OnInit {
  readonly sidenavOpen = input(false);
  @Output() toggleSidenav = new EventEmitter<void>();

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');

  private http = inject(HttpClient);
  private config = inject(ApiConfiguration);
  private fb = inject(FormBuilder);
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private cdr = inject(ChangeDetectorRef);
  readonly authService = inject(AuthService);
  readonly companyConfig = inject(CompanyConfigService);
  private readonly entityDrawer = inject(EntityDrawerService);
  private passwordSub?: Subscription;
  private passwordRequestSeq = 0;

  readonly companyName = computed(() => this.companyConfig.settings()?.companyName?.trim() || 'Daily Finance');

  get canConfigureCompany(): boolean {
    return this.authService.hasAnyRole(CONFIGURE_COMPANY_ROLES);
  }

  get canManageCollectionsAndReports(): boolean {
    return this.authService.hasAnyRole(MANAGE_COLLECTIONS_AND_REPORTS_ROLES);
  }

  onOpenSetup(): void {
    void this.router.navigate(['/settings/setup']);
  }

  // ── Search State ───────────────────────────────────────────
  searchQuery = '';
  searchResults: GlobalSearchResultDto | null = null;
  isSearching = false;
  private searchSubject = new Subject<string>();
  showSearchOverlay = false;

  // ── Notification State ─────────────────────────────────────
  notifications: NotificationDto[] = [];
  unreadCount = 0;

  // ── Profile State ──────────────────────────────────────────
  userProfile: UserResponse | null = null;
  showProfileModal = false;

  // ── Change Password State ──────────────────────────────────
  readonly showPasswordForm = signal(false);
  readonly isChangingPassword = signal(false);
  readonly passwordSuccess = signal('');
  readonly passwordError = signal('');

  readonly passwordForm = this.fb.nonNullable.group(
    {
      currentPassword: ['', [Validators.required]],
      newPassword: ['', [Validators.required, Validators.minLength(6)]],
      confirmPassword: ['', [Validators.required]]
    },
    { validators: passwordsMatchValidator }
  );

  ngOnInit(): void {
    this.loadNotifications();
    this.loadUserProfile();

    // Debounced search pipeline — cancels in-flight requests on new input
    this.searchSubject.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(query => {
        if (query.trim().length < 2) {
          this.searchResults = null;
          this.isSearching = false;
          this.cdr.markForCheck();
          return of(null);
        }
        this.isSearching = true;
        this.cdr.markForCheck();
        return searchGlobalSearch(this.http, this.config.rootUrl, { q: query });
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: (res) => {
        if (res) {
          this.searchResults = res.body || null;
        }
        this.isSearching = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.isSearching = false;
        this.cdr.markForCheck();
      }
    });
  }

  // ── Keyboard Shortcuts ─────────────────────────────────────
  onGlobalKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      const inputEl = this.searchInput()?.nativeElement;
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
        this.showSearchOverlay = true;
        this.cdr.markForCheck();
      }
      return;
    }

    if (event.key === 'Escape' && this.showSearchOverlay) {
      this.showSearchOverlay = false;
      this.searchInput()?.nativeElement.blur();
      this.cdr.markForCheck();
    }
  }

  // ── Computed display values ────────────────────────────────
  get userName(): string {
    if (this.userProfile?.fullName) return this.userProfile.fullName;
    const sessionUser = this.authService.currentUser();
    if (sessionUser?.fullName) return sessionUser.fullName;
    const role = this.authService.getRole();
    return role ? formatRoleLabel(role) : 'User';
  }

  get userInitials(): string {
    return this.userName
      .split(' ')
      .filter(Boolean)
      .map(w => w[0])
      .join('')
      .toUpperCase()
      .substring(0, 2);
  }

  get userAvatarUrl(): string | null {
    if (this.userProfile?.profilePhotoUrl && this.userProfile?.id) {
      return `${this.config.rootUrl}/api/users/profile-photo/file?userId=${this.userProfile.id}`;
    }
    return null;
  }

  get userRole(): string {
    if (this.userProfile?.roles?.length) {
      return this.userProfile.roles.map(formatRoleLabel).join(', ');
    }
    const sessionUser = this.authService.currentUser();
    if (sessionUser?.roles?.length) {
      return sessionUser.roles.map(formatRoleLabel).join(', ');
    }
    const role = this.authService.getRole();
    return role ? formatRoleLabel(role) : 'User';
  }

  // ── Sidenav ────────────────────────────────────────────────
  onToggleSidenav(): void {
    this.toggleSidenav.emit();
  }

  // ── API: Load User Profile ─────────────────────────────────
  loadUserProfile(): void {
    userGetProfile(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (res.body) {
            this.userProfile = res.body;
            this.cdr.markForCheck();
          }
        },
        error: (err) => console.error('Failed to load profile', err)
      });
  }

  // ── API: Load Notifications ────────────────────────────────
  loadNotifications(): void {
    notificationGetNotifications(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (res.body) {
            this.notifications = res.body;
            this.unreadCount = this.notifications.filter(n => !n.isRead).length;
            this.cdr.markForCheck();
          }
        },
        error: (err) => console.error('Failed to load notifications', err)
      });
  }

  onMarkRead(notif: NotificationDto, event: MouseEvent): void {
    event.stopPropagation();
    if (!notif.id) return;
    notificationMarkAsRead(this.http, this.config.rootUrl, { id: notif.id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          notif.isRead = true;
          this.unreadCount = Math.max(0, this.unreadCount - 1);
          this.snackBar.open('Marked as read', 'Close', { duration: 2000 });
          this.cdr.markForCheck();
        }
      });
  }

  onMarkAllRead(): void {
    notificationMarkAllAsRead(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.notifications.forEach(n => n.isRead = true);
          this.unreadCount = 0;
          this.snackBar.open('All notifications marked as read', 'Close', { duration: 2000 });
          this.cdr.markForCheck();
        }
      });
  }

  onOpenBroadcastDialog(event: MouseEvent): void {
    event.stopPropagation();
    const ref = this.dialog.open(BroadcastNotificationDialogComponent, {
      width: '480px',
      maxWidth: 'calc(100vw - 24px)'
    });

    ref.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((sent: boolean | undefined) => {
        if (sent) {
          this.loadNotifications();
          this.snackBar.open('Notification sent', 'Close', { duration: 2500 });
          this.cdr.markForCheck();
        }
      });
  }

  // ── API: Global Search ─────────────────────────────────────
  onSearchInput(): void {
    this.searchSubject.next(this.searchQuery);
  }

  onSearchFocus(): void {
    this.showSearchOverlay = true;
  }

  onSearchContainerFocusOut(event: FocusEvent): void {
    const container = event.currentTarget as HTMLElement;
    const nextTarget = event.relatedTarget as Node | null;
    if (nextTarget && container.contains(nextTarget)) return;
    this.showSearchOverlay = false;
    this.cdr.markForCheck();
  }

  navigateToCustomer(id: number | undefined): void {
    if (!id) return;
    this.showSearchOverlay = false;
    this.searchQuery = '';
    this.entityDrawer.openCustomer(id);
  }

  navigateToLoan(id: number | undefined): void {
    if (!id) return;
    this.showSearchOverlay = false;
    this.searchQuery = '';
    this.entityDrawer.openLoan(id);
  }

  navigateToCollections(): void {
    this.showSearchOverlay = false;
    this.searchQuery = '';
    void this.router.navigate(['/collections/verify']);
  }

  // ── Dialogs ────────────────────────────────────────────────
  onViewProfile(): void {
    this.showProfileModal = true;
  }

  closeProfileModal(): void {
    this.showProfileModal = false;
    this.resetPasswordSection();
  }

  togglePasswordForm(): void {
    const next = !this.showPasswordForm();
    this.showPasswordForm.set(next);
    if (!next) {
      this.passwordForm.reset();
      this.passwordSuccess.set('');
      this.passwordError.set('');
    }
  }

  submitPasswordChange(): void {
    if (this.passwordForm.invalid || this.isChangingPassword()) {
      this.passwordForm.markAllAsTouched();
      return;
    }

    this.passwordSub?.unsubscribe();
    const seq = ++this.passwordRequestSeq;
    const { currentPassword, newPassword } = this.passwordForm.getRawValue();
    this.isChangingPassword.set(true);
    this.passwordSuccess.set('');
    this.passwordError.set('');

    this.passwordSub = authChangePassword(this.http, this.config.rootUrl, {
      body: { currentPassword, newPassword }
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          if (seq !== this.passwordRequestSeq) return;
          this.isChangingPassword.set(false);
          this.passwordForm.reset();
          this.passwordSuccess.set('Password changed successfully.');
        },
        error: (err: unknown) => {
          if (seq !== this.passwordRequestSeq) return;
          this.isChangingPassword.set(false);
          void this.resolvePasswordError(err, seq);
        }
      });
  }

  private resetPasswordSection(): void {
    this.passwordSub?.unsubscribe();
    this.passwordSub = undefined;
    this.passwordRequestSeq += 1;
    this.showPasswordForm.set(false);
    this.isChangingPassword.set(false);
    this.passwordSuccess.set('');
    this.passwordError.set('');
    this.passwordForm.reset();
  }

  private async resolvePasswordError(err: unknown, seq: number): Promise<void> {
    const fallback = 'Failed to change password. Please verify your current password and try again.';
    if (!(err instanceof HttpErrorResponse)) {
      if (seq === this.passwordRequestSeq) this.passwordError.set(fallback);
      return;
    }

    let payload: unknown = err.error;
    if (payload instanceof Blob) {
      try {
        const text = await payload.text();
        payload = text.trim() ? JSON.parse(text) : null;
      } catch {
        if (seq === this.passwordRequestSeq) this.passwordError.set(fallback);
        return;
      }
    }
    if (seq !== this.passwordRequestSeq) return;

    if (payload && typeof payload === 'object') {
      if ('errors' in payload && Array.isArray((payload as { errors?: unknown }).errors)) {
        const messages = (payload as { errors: unknown[] }).errors.filter(
          (item): item is string => typeof item === 'string' && item.trim().length > 0
        );
        if (messages.length > 0) {
          this.passwordError.set(messages.join(' '));
          return;
        }
      }
      if ('message' in payload) {
        const msg = (payload as { message?: unknown }).message;
        if (typeof msg === 'string' && msg.trim()) {
          this.passwordError.set(msg);
          return;
        }
      }
    }

    this.passwordError.set(fallback);
  }

  onProfileBackdropKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.closeProfileModal();
    }
  }

  onMenuContainerKeydown(event: KeyboardEvent): void {
    if (
      event.key === 'Escape' ||
      event.key === 'Tab' ||
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Home' ||
      event.key === 'End'
    ) {
      return;
    }
    event.stopPropagation();
  }

  onUploadPhoto(event: Event): void {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    if (!file) return;

    this.snackBar.open('Uploading photo...', '', { duration: 2000 });
    userUploadProfilePhoto(this.http, this.config.rootUrl, { body: { file } })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          if (res.body && this.userProfile) {
            this.userProfile.profilePhotoUrl = res.body.photoUrl;
            this.snackBar.open('Profile photo updated!', 'Close', { duration: 3000 });
            this.cdr.markForCheck();
          }
        },
        error: (err) => {
          console.error('Failed to upload photo', err);
          this.snackBar.open('Failed to upload photo', 'Close', { duration: 3000 });
        }
      });
  }

  // ── Auth ───────────────────────────────────────────────────
  logout(): void {
    this.authService.logout();
  }
}
