import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiConfiguration } from '../../../api/api-configuration';
import { CashHandoversService } from './cash-handovers.service';

describe('CashHandoversService', () => {
  const rootUrl = 'https://api.example.test';
  let service: CashHandoversService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } }
      ]
    });
    service = TestBed.inject(CashHandoversService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('gets cash handovers with optional filters', () => {
    service.getAll({ date: ' 2026-12-31 ', branchId: 2, collectorId: ' u-1 ' }).subscribe();
    const req = http.expectOne(r =>
      r.url === `${rootUrl}/api/cash-handovers` &&
      r.params.get('date') === '2026-12-31' &&
      r.params.get('branchId') === '2' &&
      r.params.get('collectorId') === 'u-1'
    );
    expect(req.request.method).toBe('GET');
    req.flush([]);

    service.getAll().subscribe();
    const reqAll = http.expectOne(`${rootUrl}/api/cash-handovers`);
    expect(reqAll.request.params.keys()).toEqual([]);
    reqAll.flush([]);
  });

  it('submits and verifies a cash handover', () => {
    service.submit({
      businessDate: '2026-12-31',
      actualCashHandedOver: 5000,
      remarks: 'All notes counted',
      branchId: 1
    }).subscribe();
    const submitReq = http.expectOne(`${rootUrl}/api/cash-handovers`);
    expect(submitReq.request.method).toBe('POST');
    submitReq.flush({});

    service.verify(4, { status: 'Verified', remarks: 'Matched' }).subscribe();
    const verifyReq = http.expectOne(`${rootUrl}/api/cash-handovers/4/verify`);
    expect(verifyReq.request.method).toBe('POST');
    expect(verifyReq.request.body).toEqual({ status: 'Verified', remarks: 'Matched' });
    verifyReq.flush({});
  });
});
