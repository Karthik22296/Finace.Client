import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiConfiguration } from '../../../api/api-configuration';
import { RoutesService } from './routes.service';

describe('RoutesService', () => {
  const rootUrl = 'https://api.example.test';
  let service: RoutesService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } }
      ]
    });
    service = TestBed.inject(RoutesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets routes with optional branchId and includeInactive query params', () => {
    service.getRoutes(3, true).subscribe();
    const req = http.expectOne(r =>
      r.url === `${rootUrl}/api/routes` &&
      r.params.get('branchId') === '3' &&
      r.params.get('includeInactive') === 'true'
    );
    expect(req.request.method).toBe('GET');
    req.flush([]);

    service.getRoutes().subscribe();
    const reqDefault = http.expectOne(`${rootUrl}/api/routes`);
    expect(reqDefault.request.params.keys()).toEqual([]);
    reqDefault.flush([]);
  });

  it('creates a route and assigns an agent', () => {
    service.createRoute({
      routeName: 'North',
      areaDescription: 'Main road',
      branchId: 1,
      assignedAgentId: 'a-1'
    }).subscribe();
    const createReq = http.expectOne(`${rootUrl}/api/routes`);
    expect(createReq.request.method).toBe('POST');
    createReq.flush({});

    service.assignAgent(12, 'a-2').subscribe();
    const assignReq = http.expectOne(`${rootUrl}/api/routes/12/assign`);
    expect(assignReq.request.method).toBe('PUT');
    expect(assignReq.request.body).toEqual({ assignedAgentId: 'a-2' });
    assignReq.flush({});
  });

  it('manages route cover assignments', () => {
    service.getCovers({ routeId: 5, branchId: 2, activeOn: ' 2026-12-31 ' }).subscribe();
    const getReq = http.expectOne(r =>
      r.url === `${rootUrl}/api/routes/covers` &&
      r.params.get('routeId') === '5' &&
      r.params.get('branchId') === '2' &&
      r.params.get('activeOn') === '2026-12-31'
    );
    getReq.flush([]);

    service.getCovers().subscribe();
    http.expectOne(`${rootUrl}/api/routes/covers`).flush([]);

    service.createCover({
      collectionRouteId: 5,
      coverAgentId: 'a-3',
      startDate: '2026-12-31',
      endDate: '2027-01-02',
      reason: 'Leave'
    }).subscribe();
    const createReq = http.expectOne(`${rootUrl}/api/routes/covers`);
    expect(createReq.request.method).toBe('POST');
    createReq.flush({});

    service.deleteCover(9).subscribe();
    const delReq = http.expectOne(`${rootUrl}/api/routes/covers/9`);
    expect(delReq.request.method).toBe('DELETE');
    delReq.flush(null);
  });
});
