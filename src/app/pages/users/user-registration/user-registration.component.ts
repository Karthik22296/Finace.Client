import { ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { Branch } from '../../../../api/models/branch';
import { CreateUserRequest } from '../../../../api/models/create-user-request';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-user-registration',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './user-registration.component.html',
  styleUrl: './user-registration.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class UserRegistrationComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiConfiguration);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly form = new FormGroup({
    fullName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(8)] }),
    role: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    branchId: new FormControl<number | null>(null)
  });

  branches: Branch[] = [];
  isLoading = false;
  isLoadingBranches = false;
  error = '';
  success = '';

  get isPlatformAdmin(): boolean {
    return this.hasRole('Admin');
  }

  get isManager(): boolean {
    return this.hasRole('Manager') && !this.isPlatformAdmin;
  }

  get availableRoles(): string[] {
    return this.isPlatformAdmin ? ['Owner', 'Manager'] : this.isManager ? ['Agent'] : [];
  }

  get selectedRole(): string {
    return this.form.controls.role.value;
  }

  get needsBranchSelection(): boolean {
    return this.isPlatformAdmin && this.selectedRole === 'Manager';
  }

  ngOnInit(): void {
    this.form.controls.role.setValue(this.availableRoles[0] ?? '');
    this.form.controls.role.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(role => {
        const branchControl = this.form.controls.branchId;
        if (role === 'Manager' && this.isPlatformAdmin) {
          branchControl.setValidators([Validators.required, Validators.min(1)]);
          this.loadBranches();
        } else {
          branchControl.clearValidators();
          branchControl.setValue(null);
        }
        branchControl.updateValueAndValidity();
        this.cdr.markForCheck();
      });

    if (this.needsBranchSelection) {
      this.loadBranches();
    }
  }

  submit(): void {
    if (this.form.invalid || this.isLoading) {
      this.form.markAllAsTouched();
      return;
    }

    const role = this.selectedRole;
    const branchId = role === 'Manager'
      ? this.form.controls.branchId.value
      : this.isManager
        ? this.authService.currentUser()?.branchId ?? null
        : null;

    if (this.isManager && (!branchId || branchId <= 0)) {
      this.error = 'Your account is not assigned to a branch. Ask an administrator to assign one.';
      return;
    }

    const request: CreateUserRequest = {
      fullName: this.form.controls.fullName.value.trim(),
      email: this.form.controls.email.value.trim(),
      password: this.form.controls.password.value,
      role,
      branchId
    };

    this.isLoading = true;
    this.error = '';
    this.success = '';
    this.authService.register(request)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.success = `${role} account created successfully.`;
          this.form.reset({ fullName: '', email: '', password: '', role: this.availableRoles[0] ?? '', branchId: null });
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: error => {
          this.error = error?.message || 'Unable to create the account.';
          this.isLoading = false;
          this.cdr.markForCheck();
        }
      });
  }

  private hasRole(role: string): boolean {
    const user = this.authService.currentUser();
    return [...(user?.roles ?? []), this.authService.getRole() ?? '']
      .some(current => current.toLowerCase() === role.toLowerCase());
  }

  private loadBranches(): void {
    if (this.isLoadingBranches || this.branches.length) return;
    this.isLoadingBranches = true;
    this.http.get<Branch[]>(`${this.api.rootUrl}/api/branches`)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: branches => {
          this.branches = (branches ?? []).filter(branch => branch.isActive !== false);
          this.isLoadingBranches = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.error = 'Unable to load branches. Please try again.';
          this.isLoadingBranches = false;
          this.cdr.markForCheck();
        }
      });
  }
}
