import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiConfiguration } from '../../../api/api-configuration';
import { AuthService } from './auth.service';
import {
  TableColumnDef,
  TableLayoutService,
  clampColumnWidth,
  normalizeTableLayout
} from './table-layout.service';

describe('TableLayoutService', () => {
  const defs: readonly TableColumnDef[] = [
    { key: 'index', defaultWidth: 48, fixed: true },
    { key: 'name', defaultWidth: 220, minWidth: 120 },
    { key: 'amount', defaultWidth: 140, minWidth: 90 }
  ];

  let service: TableLayoutService;
  let http: HttpTestingController;
  let currentUser: ReturnType<typeof signal<{ id: string } | null>>;

  beforeEach(() => {
    localStorage.clear();
    currentUser = signal<{ id: string } | null>({ id: 'user-1' });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl: 'https://api.example.test' } },
        { provide: AuthService, useValue: { currentUser } }
      ]
    });
    service = TestBed.inject(TableLayoutService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('clamps column widths safely', () => {
    expect(clampColumnWidth(50, defs[1])).toBe(120);
    expect(clampColumnWidth(999, defs[1])).toBe(720);
    expect(clampColumnWidth('bad', defs[1])).toBe(220);
    expect(clampColumnWidth(185.6, defs[1])).toBe(186);
  });

  it('normalizes partial or stale saved layouts against defaults', () => {
    const result = normalizeTableLayout(
      { order: ['amount', 'removed-col', 'index'], widths: { name: 40, amount: 210 } },
      defs
    );
    expect(result.order).toEqual(['amount', 'index', 'name']);
    expect(result.widths).toEqual({ index: 48, name: 120, amount: 210 });
  });

  it('saves, loads, and resets layouts isolated per user', () => {
    service.save('customers', {
      version: 1,
      order: ['index', 'amount', 'name'],
      widths: { index: 48, name: 300, amount: 180 },
      hidden: ['amount']
    });
    expect(service.load('customers', defs).order).toEqual(['index', 'amount', 'name']);
    expect(service.load('customers', defs).widths['name']).toBe(300);
    expect(service.load('customers', defs).hidden).toEqual(['amount']);

    // Different user sees defaults
    currentUser.set({ id: 'user-2' });
    expect(service.load('customers', defs).order).toEqual(['index', 'name', 'amount']);

    // Back to user-1 and reset
    currentUser.set({ id: 'user-1' });
    service.reset('customers');
    expect(service.load('customers', defs).order).toEqual(['index', 'name', 'amount']);
  });

  it('falls back to defaults on corrupt JSON or storage errors', () => {
    localStorage.setItem('finance_table_layout_v1:user-1:loans', '{bad-json');
    expect(service.load('loans', defs).order).toEqual(['index', 'name', 'amount']);

    spyOn(Storage.prototype, 'setItem').and.throwError('QuotaExceededError');
    spyOn(Storage.prototype, 'removeItem').and.throwError('SecurityError');
    expect(() => service.save('loans', { version: 1, order: ['index'], widths: {}, hidden: [] })).not.toThrow();
    expect(() => service.reset('loans')).not.toThrow();
    http.match(req => req.url.includes('/api/user-preferences/'));
  });

  it('hydrates preferences from the API and syncs saves/resets', () => {
    let loaded: unknown = null;
    service.loadFromServer('customers', defs).subscribe(res => { loaded = res; });

    http.expectOne('https://api.example.test/api/user-preferences/customers').flush({
      componentId: 'customers',
      preferenceJson: JSON.stringify({ order: ['amount', 'index', 'name'], widths: { name: 280 }, hidden: ['amount'] }),
      updatedAt: '2026-12-30T00:00:00Z'
    });
    expect((loaded as { order: string[]; hidden: string[] }).order).toEqual(['amount', 'index', 'name']);
    expect((loaded as { hidden: string[] }).hidden).toEqual(['amount']);

    // Returns null gracefully on 404
    let missing: unknown = 'unset';
    service.loadFromServer('loans', defs).subscribe(res => { missing = res; });
    http.expectOne('https://api.example.test/api/user-preferences/loans').flush(null, { status: 404, statusText: 'Not Found' });
    expect(missing).toBeNull();
  });
});
