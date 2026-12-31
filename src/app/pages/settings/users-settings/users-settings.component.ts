import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { branchGetAll } from '../../../../api/fn/branch/branch-get-all';
import { userCreate } from '../../../../api/fn/user/user-create';
import { userDeactivate } from '../../../../api/fn/user/user-deactivate';
import { userGetAll } from '../../../../api/fn/user/user-get-all';
import { userUpdate } from '../../../../api/fn/user/user-update';
import { UserResponse } from '../../../../api/models/user-response';
import {
  OWNER_MANAGEABLE_ROLES,
  STAFF_ROLES,
  SUPER_ADMIN_ONLY_ROLES,
  formatRoleLabel
} from '../../../core/constants/roles';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { SkeletonTableComponent } from '../../../shared/components/skeleton';
import {
  ResetStaffPasswordDialogComponent,
  ResetStaffPasswordDialogData,
  ResetStaffPasswordDialogResult
} from './reset-staff-password-dialog.component';

interface BranchOption {
  branchId: number;
  branchName: string;
  isActive: boolean;
}

interface RoleOption {
  value: string;
  label: string;
}

interface StaffRowView {
  id: string;
  fullName: string;
  email: string;
  initials: string;
  primaryRole: string;
  roleLabel: string;
  rolePillClass: string;
  branchId: number | null;
  branchLabel: string;
  isActive: boolean;
  raw: UserResponse;
}

function getInitials(name: string, email: string): string {
  const source = (name || email || 'U').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function getRolePillClass(role: string): string {
  switch (role.trim().toLowerCase()) {
    case 'superadmin':
    case 'owner':
      return 'status-pill status-pill--info';
    case 'manager':
      return 'status-pill status-pill--warning';
    case 'agent':
      return 'status-pill status-pill--green';
    case 'accountant':
    default:
      return 'status-pill status-pill--neutral';
  }
}

@Component({
  selector: 'app-users-settings',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTooltipModule,
    SkeletonTableComponent
  ],
  templateUrl: './users-settings.component.html',
  styleUrl: './users-settings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UsersSettingsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);

  readonly isSuperAdmin = computed(() => this.authService.hasAnyRole(SUPER_ADMIN_ONLY_ROLES));
  readonly canResetPassword = computed(() =>
    this.authService.hasAnyRole([
      STAFF_ROLES.SuperAdmin,
      STAFF_ROLES.Owner,
      STAFF_ROLES.Manager,
      STAFF_ROLES.LegacyAdmin
    ])
  );

  readonly roleOptions = computed<readonly RoleOption[]>(() => {
    if (this.isSuperAdmin()) {
      return [
        { value: STAFF_ROLES.SuperAdmin, label: formatRoleLabel(STAFF_ROLES.SuperAdmin) },
        { value: STAFF_ROLES.Owner, label: formatRoleLabel(STAFF_ROLES.Owner) },
        { value: STAFF_ROLES.Manager, label: formatRoleLabel(STAFF_ROLES.Manager) },
        { value: STAFF_ROLES.Accountant, label: formatRoleLabel(STAFF_ROLES.Accountant) },
        { value: STAFF_ROLES.Agent, label: formatRoleLabel(STAFF_ROLES.Agent) }
      ];
    }
    return OWNER_MANAGEABLE_ROLES.map(role => ({ value: role, label: formatRoleLabel(role) }));
  });

  readonly users = signal<UserResponse[]>([]);
  readonly branches = signal<BranchOption[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly deactivatingId = signal<string | null>(null);
  readonly confirmingDeactivateId = signal<string | null>(null);
  readonly resettingPasswordId = signal<string | null>(null);

  readonly formOpen = signal(false);
  readonly editingUser = signal<UserResponse | null>(null);
  readonly searchTerm = signal('');
  readonly roleFilter = signal<string>('all');

  readonly isEditing = computed(() => this.editingUser() !== null);

  private readonly branchNameMap = computed(() => {
    const map = new Map<number, string>();
    for (const branch of this.branches()) {
      map.set(branch.branchId, branch.branchName);
    }
    return map;
  });

  readonly staffRows = computed<StaffRowView[]>(() => {
    const branchMap = this.branchNameMap();
    const canSeeAll = this.isSuperAdmin();
    const privileged = new Set(['superadmin', 'owner', 'admin']);
    return this.users()
      .filter(user => {
        if (canSeeAll) return true;
        return !(user.roles ?? []).some(r => privileged.has(r.trim().toLowerCase()));
      })
      .map(user => {
      const primaryRole = user.roles?.[0] ?? '';
      const branchId = user.branchId ?? null;
      const branchLabel = user.branchName
        ? user.branchName
        : branchId !== null
          ? (branchMap.get(branchId) ?? `Branch #${branchId}`)
          : 'All Branches';
      const fullName = user.fullName || user.email || 'Staff Member';
      const email = user.email || '';

      return {
        id: user.id ?? email,
        fullName,
        email,
        initials: getInitials(fullName, email),
        primaryRole,
        roleLabel: formatRoleLabel(primaryRole),
        rolePillClass: getRolePillClass(primaryRole),
        branchId,
        branchLabel,
        isActive: user.isActive !== false,
        raw: user
      };
    });
  });

  readonly activeCount = computed(() => this.staffRows().filter(u => u.isActive).length);
  readonly inactiveCount = computed(() => this.staffRows().filter(u => !u.isActive).length);

  readonly filteredRows = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    const role = this.roleFilter();
    return this.staffRows().filter(row => {
      if (role !== 'all' && row.primaryRole !== role) return false;
      if (!query) return true;
      return (
        row.fullName.toLowerCase().includes(query) ||
        row.email.toLowerCase().includes(query) ||
        row.roleLabel.toLowerCase().includes(query) ||
        row.branchLabel.toLowerCase().includes(query)
      );
    });
  });

  readonly userForm = this.fb.group({
    fullName: this.fb.nonNullable.control('', [Validators.required, Validators.maxLength(150)]),
    email: this.fb.nonNullable.control('', [Validators.required, Validators.email]),
    password: this.fb.nonNullable.control('', [Validators.required, Validators.minLength(6)]),
    role: this.fb.nonNullable.control<string>(STAFF_ROLES.Agent, [Validators.required]),
    branchId: this.fb.control<number | null>(null),
    isActive: this.fb.nonNullable.control(true)
  });

  ngOnInit(): void {
    this.loadUsers();
    this.loadBranches();
  }

  loadUsers(): void {
    this.loading.set(true);
    this.loadError.set(null);

    userGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          this.users.set(Array.isArray(response.body) ? response.body : []);
          this.loading.set(false);
        },
        error: async (err: unknown) => {
          this.loading.set(false);
          this.loadError.set(await this.readErrorMessage(err, 'Unable to load staff accounts.'));
        }
      });
  }

  loadBranches(): void {
    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<BranchOption[]>(response.body, []);
          this.branches.set(Array.isArray(data) ? data : []);
        },
        error: () => {
          // Non-blocking: branch dropdown falls back to "All Branches (Optional)"
        }
      });
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    this.searchTerm.set(input?.value ?? '');
  }

  onRoleFilterChange(role: string): void {
    this.roleFilter.set(role);
  }

  openCreateForm(): void {
    this.editingUser.set(null);
    this.userForm.controls.email.setValidators([Validators.required, Validators.email]);
    this.userForm.controls.password.setValidators([Validators.required, Validators.minLength(6)]);
    this.userForm.controls.email.enable();
    this.userForm.controls.password.enable();
    this.userForm.reset({
      fullName: '',
      email: '',
      password: '',
      role: STAFF_ROLES.Agent,
      branchId: null,
      isActive: true
    });
    this.userForm.controls.email.updateValueAndValidity();
    this.userForm.controls.password.updateValueAndValidity();
    this.formOpen.set(true);
    this.confirmingDeactivateId.set(null);
  }

  openEditForm(row: StaffRowView): void {
    this.editingUser.set(row.raw);
    this.userForm.controls.email.clearValidators();
    this.userForm.controls.password.clearValidators();
    this.userForm.controls.email.disable();
    this.userForm.controls.password.disable();
    this.userForm.reset({
      fullName: row.fullName,
      email: row.email,
      password: '',
      role: row.primaryRole || STAFF_ROLES.Agent,
      branchId: row.branchId,
      isActive: row.isActive
    });
    this.userForm.controls.email.updateValueAndValidity();
    this.userForm.controls.password.updateValueAndValidity();
    this.formOpen.set(true);
    this.confirmingDeactivateId.set(null);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.editingUser.set(null);
  }

  saveUser(): void {
    if (this.userForm.invalid) {
      this.userForm.markAllAsTouched();
      this.toast.error(
        this.isEditing()
          ? 'Please enter a valid full name and role.'
          : 'Please complete name, email, password (min 6 chars), and role.'
      );
      return;
    }

    const raw = this.userForm.getRawValue();
    const fullName = raw.fullName.trim();
    if (!fullName) {
      this.toast.error('Full name cannot be empty.');
      return;
    }

    this.saving.set(true);
    const editing = this.editingUser();

    if (editing?.id) {
      userUpdate(this.http, this.config.rootUrl, {
        id: editing.id,
        body: {
          fullName,
          role: raw.role,
          branchId: raw.branchId,
          isActive: raw.isActive
        }
      })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: () => {
            this.saving.set(false);
            this.closeForm();
            this.toast.success(`Staff account "${fullName}" updated.`);
            this.loadUsers();
          },
          error: async (err: unknown) => {
            this.saving.set(false);
            this.toast.error(await this.readErrorMessage(err, 'Failed to update staff account.'));
          }
        });
      return;
    }

    userCreate(this.http, this.config.rootUrl, {
      body: {
        fullName,
        email: raw.email.trim(),
        password: raw.password,
        role: raw.role,
        branchId: raw.branchId
      }
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.closeForm();
          this.toast.success(`Staff account "${fullName}" created.`);
          this.loadUsers();
        },
        error: async (err: unknown) => {
          this.saving.set(false);
          this.toast.error(await this.readErrorMessage(err, 'Failed to create staff account.'));
        }
      });
  }

  requestDeactivate(userId: string): void {
    this.confirmingDeactivateId.set(userId);
  }

  openResetPasswordDialog(row: StaffRowView): void {
    if (!this.canResetPassword()) {
      return;
    }

    const data: ResetStaffPasswordDialogData = {
      userId: row.id,
      fullName: row.fullName,
      email: row.email
    };

    const dialogRef = this.dialog.open<
      ResetStaffPasswordDialogComponent,
      ResetStaffPasswordDialogData,
      ResetStaffPasswordDialogResult
    >(ResetStaffPasswordDialogComponent, {
      width: '440px',
      maxWidth: '95vw',
      data
    });

    dialogRef.afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(result => {
        if (!result) {
          return;
        }
        this.resettingPasswordId.set(row.id);
        this.http.post<{ message?: string }>(
          `${this.config.rootUrl}/api/users/${encodeURIComponent(row.id)}/reset-password`,
          { newPassword: result.newPassword, reason: result.reason }
        )
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: response => {
              this.resettingPasswordId.set(null);
              this.toast.success(response?.message || `Password reset for "${row.fullName}".`);
            },
            error: async (err: unknown) => {
              this.resettingPasswordId.set(null);
              this.toast.error(await this.readErrorMessage(err, 'Failed to reset staff password.'));
            }
          });
      });
  }

  cancelDeactivate(): void {
    this.confirmingDeactivateId.set(null);
  }

  confirmDeactivate(row: StaffRowView): void {
    this.deactivatingId.set(row.id);
    userDeactivate(this.http, this.config.rootUrl, { id: row.id })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deactivatingId.set(null);
          this.confirmingDeactivateId.set(null);
          this.users.update(list =>
            list.map(user => (user.id === row.id ? { ...user, isActive: false } : user))
          );
          this.toast.success(`Staff account "${row.fullName}" deactivated.`);
        },
        error: async (err: unknown) => {
          this.deactivatingId.set(null);
          this.toast.error(await this.readErrorMessage(err, 'Failed to deactivate staff account.'));
        }
      });
  }

  private async readErrorMessage(err: unknown, fallback: string): Promise<string> {
    if (err instanceof HttpErrorResponse) {
      let body: unknown = err.error;
      if (body instanceof Blob) {
        body = await parseBlobJson<unknown>(body, null);
      }
      if (typeof body === 'object' && body !== null) {
        const record = body as { message?: string; error?: string; errors?: string[] };
        if (record.message) return record.message;
        if (record.error) return record.error;
        if (Array.isArray(record.errors) && record.errors.length > 0) {
          return record.errors.join(' ');
        }
      }
    }
    return fallback;
  }
}
