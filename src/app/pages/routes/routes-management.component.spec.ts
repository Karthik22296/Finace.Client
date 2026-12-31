import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { MatSelect } from '@angular/material/select';
import { Subject, of, throwError } from 'rxjs';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from '../../core/services/auth.service';
import { RouteCoverResponse, RouteResponse, RoutesService } from '../../core/services/routes.service';
import { ToastService } from '../../core/services/toast.service';
import { RoutesManagementComponent } from './routes-management.component';

function jsonBlob(payload: unknown): Blob {
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

describe('RoutesManagementComponent', () => {
  const rootUrl = 'https://api.example.test';
  let routesService: jasmine.SpyObj<RoutesService>;
  let authService: jasmine.SpyObj<AuthService>;
  let toast: jasmine.SpyObj<ToastService>;
  let http: HttpTestingController;
  let component: RoutesManagementComponent;

  const sampleRoute: RouteResponse = {
    collectionRouteId: 1,
    routeName: 'Madurai North',
    areaDescription: 'Anna Nagar',
    branchId: 10,
    branchName: 'Madurai Main',
    assignedAgentId: 'a-1',
    assignedAgentName: 'Arun Kumar',
    isActive: true,
    createdAtUtc: '2026-12-01T00:00:00Z',
    updatedAtUtc: '2026-12-01T00:00:00Z'
  };

  const today = new Date().toISOString().slice(0, 10);
  const sampleCover: RouteCoverResponse = {
    routeCoverAssignmentId: 2,
    collectionRouteId: 1,
    routeName: 'Madurai North',
    branchId: 10,
    coverAgentId: 'a-2',
    coverAgentName: 'Bala Ravi',
    startDate: today,
    endDate: today,
    reason: 'Leave',
    assignedBy: 'mgr-1',
    createdAtUtc: '2026-12-31T00:00:00Z'
  };

  beforeEach(async () => {
    routesService = jasmine.createSpyObj<RoutesService>('RoutesService', [
      'getRoutes',
      'createRoute',
      'assignAgent',
      'getCovers',
      'createCover',
      'deleteCover'
    ]);
    authService = jasmine.createSpyObj<AuthService>('AuthService', ['hasAnyRole', 'currentUser']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);

    authService.hasAnyRole.and.returnValue(true);
    authService.currentUser.and.returnValue({
      id: 'owner-1',
      role: 'Owner',
      roles: ['Owner'],
      branchId: 10
    });
    routesService.getRoutes.and.returnValue(of([sampleRoute]));
    routesService.getCovers.and.returnValue(of([sampleCover]));

    await TestBed.configureTestingModule({
      imports: [RoutesManagementComponent, NoopAnimationsModule],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: RoutesService, useValue: routesService },
        { provide: AuthService, useValue: authService },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(RoutesManagementComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  it('loads routes, covers, branches, and agents on init', async () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/branches`).flush(jsonBlob([{ branchId: 10, branchName: 'Madurai Main', isActive: true }]));
    http.expectOne(`${rootUrl}/api/users`).flush([{ id: 'a-1', fullName: 'Arun Kumar', isActive: true }]);
    await new Promise(resolve => setTimeout(resolve, 60));

    expect(component.loading()).toBeFalse();
    expect(component.routes()).toEqual([sampleRoute]);
    expect(component.covers()).toEqual([sampleCover]);
    expect(component.assignedRoutesCount()).toBe(1);
    expect(component.activeCoversCount()).toBe(1);
    expect(component.branches().length).toBe(1);
    expect(component.agents().length).toBe(1);
  });

  it('sets loadError when loading routes fails and supports toggleIncludeInactive', () => {
    routesService.getRoutes.and.returnValue(throwError(() => new Error('boom')));
    component.loadData();
    expect(component.loading()).toBeFalse();
    expect(component.loadError()).toBe('Unable to load collection routes and cover assignments.');

    routesService.getRoutes.and.returnValue(of([sampleRoute]));
    component.toggleIncludeInactive(true);
    expect(component.includeInactive()).toBeTrue();
    expect(routesService.getRoutes).toHaveBeenCalledWith(null, true);
  });

  it('validates and creates a route, and handles errors', () => {
    component.openRouteForm();
    component.submitRoute();
    expect(routesService.createRoute).not.toHaveBeenCalled();

    component.routeForm.patchValue({ routeName: '   ' });
    component.submitRoute();
    expect(routesService.createRoute).not.toHaveBeenCalled();

    component.routeForm.patchValue({ routeName: 'Salem West', branchId: null });
    component.submitRoute();
    expect(component.routeFormError()).toBe('Please select a branch for the new route.');

    const created: RouteResponse = { ...sampleRoute, collectionRouteId: 5, routeName: 'Salem West', branchId: 10 };
    routesService.createRoute.and.returnValue(of(created));
    component.routeForm.patchValue({ routeName: 'Salem West', areaDescription: 'Bus stand', branchId: 10 });
    component.submitRoute();

    expect(component.routes().some(r => r.collectionRouteId === 5)).toBeTrue();
    expect(component.showRouteForm()).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Route "Salem West" created.');

    component.openRouteForm();
    component.routeForm.patchValue({ routeName: 'Dup', branchId: 10 });
    routesService.createRoute.and.returnValue(throwError(() => new Error('fail')));
    component.submitRoute();
    expect(component.routeFormError()).toBe('Failed to create collection route.');
    component.closeRouteForm();
    expect(component.showRouteForm()).toBeFalse();
  });

  it('assigns and unassigns agent on a route', () => {
    component.routes.set([sampleRoute]);
    component.assignAgent(sampleRoute, 'a-1');
    expect(routesService.assignAgent).not.toHaveBeenCalled();

    const updated = { ...sampleRoute, assignedAgentId: 'a-2', assignedAgentName: 'Bala Ravi' };
    routesService.assignAgent.and.returnValue(of(updated));
    component.assignAgent(sampleRoute, 'a-2');
    expect(component.routes()[0].assignedAgentId).toBe('a-2');
    expect(toast.success).toHaveBeenCalledWith('Assigned Bala Ravi to "Madurai North".');

    routesService.assignAgent.and.returnValue(of({ ...sampleRoute, assignedAgentId: null, assignedAgentName: null }));
    component.assignAgent(sampleRoute, null);
    expect(toast.success).toHaveBeenCalledWith('Unassigned agent from "Madurai North".');

    routesService.assignAgent.and.returnValue(throwError(() => new Error('err')));
    const selectSpy = jasmine.createSpyObj<MatSelect>('MatSelect', ['writeValue']);
    component.assignAgent(sampleRoute, 'a-3', selectSpy);
    expect(selectSpy.writeValue).toHaveBeenCalledWith(sampleRoute.assignedAgentId);
    expect(toast.error).toHaveBeenCalledWith('Failed to assign agent to route.');
  });

  it('cancels previous in-flight loadData request when called again', () => {
    const first$ = new Subject<RouteResponse[]>();
    const second$ = new Subject<RouteResponse[]>();
    routesService.getRoutes.and.returnValues(first$.asObservable(), second$.asObservable());
    routesService.getCovers.and.returnValue(of([sampleCover]));

    component.loadData();
    component.loadData();

    first$.next([{ ...sampleRoute, routeName: 'Stale' }]);
    first$.complete();
    expect(component.routes()).toEqual([]);

    second$.next([sampleRoute]);
    second$.complete();
    expect(component.routes()).toEqual([sampleRoute]);
  });

  it('validates, creates, and deletes cover assignments', () => {
    component.routes.set([sampleRoute]);
    component.openCoverForm(1);
    component.submitCover();
    expect(routesService.createCover).not.toHaveBeenCalled();

    component.coverForm.patchValue({
      collectionRouteId: 1,
      coverAgentId: 'a-2',
      startDate: '2026-12-31',
      endDate: '2026-12-30'
    });
    component.submitCover();
    expect(component.coverFormError()).toBe('End date must be on or after start date.');

    routesService.createCover.and.returnValue(of(sampleCover));
    component.coverForm.patchValue({
      collectionRouteId: 1,
      coverAgentId: 'a-2',
      startDate: today,
      endDate: today,
      reason: 'Sick leave'
    });
    component.submitCover();
    expect(component.covers().length).toBe(1);
    expect(component.showCoverForm()).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Temporary cover agent assigned.');

    component.openCoverForm(1);
    component.coverForm.patchValue({ collectionRouteId: 1, coverAgentId: 'a-2', startDate: today, endDate: today });
    routesService.createCover.and.returnValue(throwError(() => new Error('fail')));
    component.submitCover();
    expect(component.coverFormError()).toBe('Failed to assign cover agent.');
    component.closeCoverForm();
    expect(component.showCoverForm()).toBeFalse();

    routesService.deleteCover.and.returnValue(of(void 0));
    component.deleteCover(sampleCover);
    expect(component.covers()).toEqual([]);
    expect(toast.success).toHaveBeenCalledWith('Cover assignment removed.');

    component.covers.set([sampleCover]);
    routesService.deleteCover.and.returnValue(throwError(() => new Error('fail')));
    component.deleteCover(sampleCover);
    expect(toast.error).toHaveBeenCalledWith('Failed to remove cover assignment.');
  });
});
