import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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
  let currentUser: ReturnType<typeof signal<{ id: string } | null>>;

  beforeEach(() => {
    localStorage.clear();
    currentUser = signal<{ id: string } | null>({ id: 'user-1' });
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser } }
      ]
    });
    service = TestBed.inject(TableLayoutService);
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
      order: ['index', 'amount', 'name'],
      widths: { index: 48, name: 300, amount: 180 }
    });
    expect(service.load('customers', defs).order).toEqual(['index', 'amount', 'name']);
    expect(service.load('customers', defs).widths['name']).toBe(300);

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
    expect(() => service.save('loans', { order: ['index'], widths: {} })).not.toThrow();
    expect(() => service.reset('loans')).not.toThrow();
  });
});
