import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { branchCreate } from '../../../../api/fn/branch/branch-create';
import { branchDelete } from '../../../../api/fn/branch/branch-delete';
import { branchGetAll } from '../../../../api/fn/branch/branch-get-all';
import { branchUpdate } from '../../../../api/fn/branch/branch-update';
import { ToastService } from '../../../core/services/toast.service';
import { parseBlobJson } from '../../../shared/utils/api-response.util';
import { SkeletonTableComponent } from '../../../shared/components/skeleton';

export interface BranchResponse {
  branchId: number;
  branchName: string;
  place: string;
  isActive: boolean;
  createdAt: string;
}

type StatusFilter = 'all' | 'active' | 'inactive';

@Component({
  selector: 'app-branches-settings',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTooltipModule,
    SkeletonTableComponent
  ],
  templateUrl: './branches-settings.component.html',
  styleUrl: './branches-settings.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BranchesSettingsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly branches = signal<BranchResponse[]>([]);
  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly saving = signal(false);
  readonly deactivatingId = signal<number | null>(null);
  readonly confirmingDeactivateId = signal<number | null>(null);

  readonly formOpen = signal(false);
  readonly editingBranchId = signal<number | null>(null);
  readonly searchTerm = signal('');
  readonly statusFilter = signal<StatusFilter>('all');

  readonly isEditing = computed(() => this.editingBranchId() !== null);
  readonly activeCount = computed(() => this.branches().filter(b => b.isActive).length);
  readonly inactiveCount = computed(() => this.branches().filter(b => !b.isActive).length);

  readonly filteredBranches = computed(() => {
    const query = this.searchTerm().trim().toLowerCase();
    const status = this.statusFilter();
    return this.branches().filter(branch => {
      if (status === 'active' && !branch.isActive) return false;
      if (status === 'inactive' && branch.isActive) return false;
      if (!query) return true;
      return (
        branch.branchName.toLowerCase().includes(query) ||
        branch.place.toLowerCase().includes(query)
      );
    });
  });

  readonly branchForm = this.fb.nonNullable.group({
    branchName: ['', [Validators.required, Validators.maxLength(120)]],
    place: ['', [Validators.required, Validators.maxLength(150)]],
    isActive: [true]
  });

  ngOnInit(): void {
    this.loadBranches();
  }

  loadBranches(): void {
    this.loading.set(true);
    this.loadError.set(null);

    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<BranchResponse[]>(response.body, []);
          this.branches.set(Array.isArray(data) ? data : []);
          this.loading.set(false);
        },
        error: async (err: unknown) => {
          this.loading.set(false);
          this.loadError.set(await this.readErrorMessage(err, 'Unable to load branches.'));
        }
      });
  }

  onSearchInput(event: Event): void {
    const input = event.target as HTMLInputElement | null;
    this.searchTerm.set(input?.value ?? '');
  }

  onStatusFilterChange(value: StatusFilter): void {
    this.statusFilter.set(value);
  }

  openCreateForm(): void {
    this.editingBranchId.set(null);
    this.branchForm.reset({ branchName: '', place: '', isActive: true });
    this.formOpen.set(true);
    this.confirmingDeactivateId.set(null);
  }

  openEditForm(branch: BranchResponse): void {
    this.editingBranchId.set(branch.branchId);
    this.branchForm.reset({
      branchName: branch.branchName,
      place: branch.place,
      isActive: branch.isActive
    });
    this.formOpen.set(true);
    this.confirmingDeactivateId.set(null);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.editingBranchId.set(null);
    this.branchForm.reset({ branchName: '', place: '', isActive: true });
  }

  saveBranch(): void {
    if (this.branchForm.invalid) {
      this.branchForm.markAllAsTouched();
      this.toast.error('Please enter a branch name and place.');
      return;
    }

    const raw = this.branchForm.getRawValue();
    const branchName = raw.branchName.trim();
    const place = raw.place.trim();
    if (!branchName || !place) {
      this.toast.error('Branch name and place cannot be empty.');
      return;
    }

    this.saving.set(true);
    const editId = this.editingBranchId();

    if (editId !== null) {
      branchUpdate(this.http, this.config.rootUrl, {
        id: editId,
        body: { branchName, place, isActive: raw.isActive }
      })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: async response => {
            const updated = await parseBlobJson<BranchResponse | null>(response.body, null);
            if (updated) {
              this.branches.update(list =>
                list.map(item => (item.branchId === editId ? updated : item))
              );
            } else {
              this.loadBranches();
            }
            this.saving.set(false);
            this.closeForm();
            this.toast.success(`Branch "${branchName}" updated.`);
          },
          error: async (err: unknown) => {
            this.saving.set(false);
            this.toast.error(await this.readErrorMessage(err, 'Failed to update branch.'));
          }
        });
      return;
    }

    branchCreate(this.http, this.config.rootUrl, {
      body: { branchName, place }
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const created = await parseBlobJson<BranchResponse | null>(response.body, null);
          if (created) {
            this.branches.update(list => [...list, created]);
          } else {
            this.loadBranches();
          }
          this.saving.set(false);
          this.closeForm();
          this.toast.success(`Branch "${branchName}" created.`);
        },
        error: async (err: unknown) => {
          this.saving.set(false);
          this.toast.error(await this.readErrorMessage(err, 'Failed to create branch.'));
        }
      });
  }

  requestDeactivate(branchId: number): void {
    this.confirmingDeactivateId.set(branchId);
  }

  cancelDeactivate(): void {
    this.confirmingDeactivateId.set(null);
  }

  confirmDeactivate(branch: BranchResponse): void {
    this.deactivatingId.set(branch.branchId);
    branchDelete(this.http, this.config.rootUrl, { id: branch.branchId })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deactivatingId.set(null);
          this.confirmingDeactivateId.set(null);
          this.branches.update(list =>
            list.map(item => (item.branchId === branch.branchId ? { ...item, isActive: false } : item))
          );
          this.toast.success(`Branch "${branch.branchName}" deactivated.`);
        },
        error: async (err: unknown) => {
          this.deactivatingId.set(null);
          this.toast.error(await this.readErrorMessage(err, 'Failed to deactivate branch.'));
        }
      });
  }

  private async readErrorMessage(err: unknown, fallback: string): Promise<string> {
    if (err instanceof HttpErrorResponse) {
      if (err.error instanceof Blob) {
        const parsed = await parseBlobJson<{ error?: string; message?: string } | null>(err.error, null);
        if (parsed?.message) return parsed.message;
        if (parsed?.error) return parsed.error;
      } else if (typeof err.error === 'object' && err.error !== null) {
        const body = err.error as { error?: string; message?: string };
        if (body.message) return body.message;
        if (body.error) return body.error;
      }
    }
    return fallback;
  }
}
