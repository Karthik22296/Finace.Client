import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Subscription, forkJoin } from 'rxjs';
import { ApiConfiguration } from '../../../api/api-configuration';
import { branchGetAll } from '../../../api/fn/branch/branch-get-all';
import { userGetAll } from '../../../api/fn/user/user-get-all';
import { UserResponse } from '../../../api/models/user-response';
import { BRANCH_LEADERS_AND_ABOVE_ROLES, CONFIGURE_COMPANY_ROLES } from '../../core/constants/roles';
import { AuthService } from '../../core/services/auth.service';
import { RouteCoverResponse, RouteResponse, RoutesService } from '../../core/services/routes.service';
import { ToastService } from '../../core/services/toast.service';
import { PageBreadcrumbComponent } from '../../shared/components/page-breadcrumb.component';
import { extractHttpErrorMessage, parseBlobJson } from '../../shared/utils/api-response.util';
import { todayLocalDate, toLocalDateString } from '../../shared/utils/local-date.util';

interface BranchOption {
  branchId: number;
  branchName: string;
  isActive: boolean;
}

interface AgentOption {
  id: string;
  fullName: string;
}

function currentLocalDate(): string {
  return toLocalDateString(todayLocalDate());
}

@Component({
  selector: 'app-routes-management',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    MatSlideToggleModule,
    MatTooltipModule,
    PageBreadcrumbComponent
  ],
  templateUrl: './routes-management.component.html',
  styleUrl: './routes-management.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RoutesManagementComponent implements OnInit {
  private readonly routesService = inject(RoutesService);
  private readonly authService = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly canManageRoutes = computed(() => this.authService.hasAnyRole(BRANCH_LEADERS_AND_ABOVE_ROLES));
  readonly isPlatformOrOwner = computed(() => this.authService.hasAnyRole(CONFIGURE_COMPANY_ROLES));

  readonly routes = signal<RouteResponse[]>([]);
  readonly covers = signal<RouteCoverResponse[]>([]);
  readonly branches = signal<BranchOption[]>([]);
  readonly agents = signal<AgentOption[]>([]);

  readonly loading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly includeInactive = signal(false);
  readonly showRouteForm = signal(false);
  readonly showCoverForm = signal(false);
  readonly savingRoute = signal(false);
  readonly savingCover = signal(false);
  readonly assigningRouteId = signal<number | null>(null);
  readonly deletingCoverId = signal<number | null>(null);
  readonly routeFormError = signal<string | null>(null);
  readonly coverFormError = signal<string | null>(null);

  readonly assignedRoutesCount = computed(() => this.routes().filter(r => Boolean(r.assignedAgentId)).length);
  readonly activeCoversCount = computed(() => {
    const today = currentLocalDate();
    return this.covers().filter(c => c.startDate <= today && c.endDate >= today).length;
  });

  private loadSub: Subscription | null = null;

  readonly routeForm = new FormGroup<{
    routeName: FormControl<string>;
    areaDescription: FormControl<string>;
    branchId: FormControl<number | null>;
    assignedAgentId: FormControl<string | null>;
  }>({
    routeName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(120)] }),
    areaDescription: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(250)] }),
    branchId: new FormControl<number | null>(null),
    assignedAgentId: new FormControl<string | null>(null)
  });

  readonly coverForm = new FormGroup<{
    collectionRouteId: FormControl<number | null>;
    coverAgentId: FormControl<string>;
    startDate: FormControl<string>;
    endDate: FormControl<string>;
    reason: FormControl<string>;
  }>({
    collectionRouteId: new FormControl<number | null>(null, [Validators.required]),
    coverAgentId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    startDate: new FormControl(currentLocalDate(), { nonNullable: true, validators: [Validators.required] }),
    endDate: new FormControl(currentLocalDate(), { nonNullable: true, validators: [Validators.required] }),
    reason: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(200)] })
  });

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.loadSub?.unsubscribe());
    this.loadData();
    if (this.canManageRoutes()) {
      this.loadLookups();
    }
  }

  loadData(): void {
    this.loadSub?.unsubscribe();
    this.loading.set(true);
    this.loadError.set(null);

    this.loadSub = forkJoin({
      routes: this.routesService.getRoutes(null, this.includeInactive()),
      covers: this.routesService.getCovers()
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ routes, covers }) => {
          this.routes.set(Array.isArray(routes) ? routes : []);
          this.covers.set(Array.isArray(covers) ? covers : []);
          this.loading.set(false);
        },
        error: (err: unknown) => {
          this.loading.set(false);
          this.loadError.set(extractHttpErrorMessage(err, 'Unable to load collection routes and cover assignments.'));
        }
      });
  }

  loadLookups(): void {
    branchGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: async response => {
          const data = await parseBlobJson<BranchOption[]>(response.body, []);
          this.branches.set(Array.isArray(data) ? data.filter(b => b.isActive !== false) : []);
        },
        error: () => {
          // Non-blocking lookup failure
        }
      });

    userGetAll(this.http, this.config.rootUrl)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: response => {
          const list: UserResponse[] = Array.isArray(response.body) ? response.body : [];
          this.agents.set(
            list
              .filter(u => u.isActive !== false && Boolean(u.id))
              .map(u => ({
                id: u.id as string,
                fullName: (u.fullName || u.email || 'Staff Member').trim()
              }))
          );
        },
        error: () => {
          // Non-blocking lookup failure
        }
      });
  }

  toggleIncludeInactive(checked: boolean): void {
    this.includeInactive.set(checked);
    this.loadData();
  }

  openRouteForm(): void {
    this.routeFormError.set(null);
    this.routeForm.reset({
      routeName: '',
      areaDescription: '',
      branchId: this.authService.currentUser()?.branchId ?? null,
      assignedAgentId: null
    });
    this.showRouteForm.set(true);
    this.showCoverForm.set(false);
  }

  closeRouteForm(): void {
    this.showRouteForm.set(false);
    this.routeFormError.set(null);
  }

  submitRoute(): void {
    if (this.routeForm.invalid) {
      this.routeForm.markAllAsTouched();
      return;
    }

    const raw = this.routeForm.getRawValue();
    const routeName = raw.routeName.trim();
    if (!routeName) {
      this.routeForm.controls.routeName.setValue('');
      this.routeForm.controls.routeName.markAsTouched();
      return;
    }

    if (this.isPlatformOrOwner() && !(raw.branchId && raw.branchId > 0)) {
      this.routeFormError.set('Please select a branch for the new route.');
      return;
    }

    this.savingRoute.set(true);
    this.routeFormError.set(null);

    this.routesService.createRoute({
      routeName,
      areaDescription: raw.areaDescription.trim() || null,
      branchId: raw.branchId,
      assignedAgentId: raw.assignedAgentId || null
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: created => {
          this.savingRoute.set(false);
          this.routes.update(list => [...list, created].sort((a, b) => a.routeName.localeCompare(b.routeName)));
          this.showRouteForm.set(false);
          this.toast.success(`Route "${created.routeName}" created.`);
        },
        error: (err: unknown) => {
          this.savingRoute.set(false);
          const msg = extractHttpErrorMessage(err, 'Failed to create collection route.');
          this.routeFormError.set(msg);
          this.toast.error(msg);
        }
      });
  }

  assignAgent(route: RouteResponse, agentId: string | null, select?: MatSelect): void {
    const normalized = agentId || null;
    if (normalized === route.assignedAgentId) {
      return;
    }

    this.assigningRouteId.set(route.collectionRouteId);
    this.routesService.assignAgent(route.collectionRouteId, normalized)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: updated => {
          this.assigningRouteId.set(null);
          this.routes.update(list =>
            list.map(r => (r.collectionRouteId === updated.collectionRouteId ? updated : r))
          );
          this.toast.success(
            updated.assignedAgentName
              ? `Assigned ${updated.assignedAgentName} to "${updated.routeName}".`
              : `Unassigned agent from "${updated.routeName}".`
          );
        },
        error: (err: unknown) => {
          this.assigningRouteId.set(null);
          select?.writeValue(route.assignedAgentId);
          this.toast.error(extractHttpErrorMessage(err, 'Failed to assign agent to route.'));
        }
      });
  }

  openCoverForm(routeId?: number): void {
    const today = currentLocalDate();
    this.coverFormError.set(null);
    this.coverForm.reset({
      collectionRouteId: routeId ?? this.routes()[0]?.collectionRouteId ?? null,
      coverAgentId: '',
      startDate: today,
      endDate: today,
      reason: ''
    });
    this.showCoverForm.set(true);
    this.showRouteForm.set(false);
  }

  closeCoverForm(): void {
    this.showCoverForm.set(false);
    this.coverFormError.set(null);
  }

  submitCover(): void {
    if (this.coverForm.invalid) {
      this.coverForm.markAllAsTouched();
      return;
    }

    const raw = this.coverForm.getRawValue();
    if (!raw.collectionRouteId) {
      this.coverFormError.set('Please select a collection route.');
      return;
    }
    if (raw.endDate < raw.startDate) {
      this.coverFormError.set('End date must be on or after start date.');
      return;
    }

    this.savingCover.set(true);
    this.coverFormError.set(null);

    this.routesService.createCover({
      collectionRouteId: raw.collectionRouteId,
      coverAgentId: raw.coverAgentId,
      startDate: raw.startDate,
      endDate: raw.endDate,
      reason: raw.reason.trim() || null
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: created => {
          this.savingCover.set(false);
          this.covers.update(list => [created, ...list]);
          this.showCoverForm.set(false);
          this.toast.success('Temporary cover agent assigned.');
        },
        error: (err: unknown) => {
          this.savingCover.set(false);
          const msg = extractHttpErrorMessage(err, 'Failed to assign cover agent.');
          this.coverFormError.set(msg);
          this.toast.error(msg);
        }
      });
  }

  deleteCover(cover: RouteCoverResponse): void {
    this.deletingCoverId.set(cover.routeCoverAssignmentId);
    this.routesService.deleteCover(cover.routeCoverAssignmentId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.deletingCoverId.set(null);
          this.covers.update(list =>
            list.filter(c => c.routeCoverAssignmentId !== cover.routeCoverAssignmentId)
          );
          this.toast.success('Cover assignment removed.');
        },
        error: (err: unknown) => {
          this.deletingCoverId.set(null);
          this.toast.error(extractHttpErrorMessage(err, 'Failed to remove cover assignment.'));
        }
      });
  }
}
