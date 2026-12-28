import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApiConfiguration } from '../../../api/api-configuration';
import { LookupService } from './lookup.service';

describe('LookupService', () => {
  let service: LookupService;
  let http: HttpTestingController;
  const rootUrl = 'https://api.example.test';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } }
      ]
    });
    service = TestBed.inject(LookupService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads and caches lookup values by lookup type', () => {
    const first = service.getLookupValues(12);
    const second = service.getLookupValues(12);
    expect(first).toBe(second);

    let firstResult: unknown;
    let secondResult: unknown;
    first.subscribe(value => firstResult = value);
    second.subscribe(value => secondResult = value);

    const request = http.expectOne(`${rootUrl}/api/lookups/12`);
    expect(request.request.method).toBe('GET');
    const values = [{ id: 1, lookupTypeId: 12, code: 'ACTIVE', displayName: 'Active', sortOrder: 1 }];
    request.flush(values);
    expect(firstResult).toEqual(values);
    expect(secondResult).toEqual(values);
  });

  it('keeps different lookup types in separate cache entries', () => {
    service.getLookupValues(1).subscribe();
    service.getLookupValues(2).subscribe();
    http.expectOne(`${rootUrl}/api/lookups/1`).flush([]);
    http.expectOne(`${rootUrl}/api/lookups/2`).flush([]);
  });
});
