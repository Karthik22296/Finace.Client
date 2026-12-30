import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/services/auth.service';
import { TableColumnDef, TableLayoutService } from '../../core/services/table-layout.service';
import { TableLayoutController } from '../utils/table-layout-controller';
import { VtableColSettingsMenuComponent } from './vtable-col-settings-menu.component';

const DEFS: readonly TableColumnDef[] = [
  { key: 'index', defaultWidth: 48, fixed: true },
  { key: 'name', defaultWidth: 180, minWidth: 90 }
];

describe('VtableColSettingsMenuComponent', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [VtableColSettingsMenuComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: signal({ id: 'u1' }) } }
      ]
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('renders the column settings gear button bound to the layout controller', () => {
    const service = TestBed.inject(TableLayoutService);
    const layout = new TableLayoutController('menu-test', DEFS, service);
    const fixture = TestBed.createComponent(VtableColSettingsMenuComponent);
    fixture.componentRef.setInput('layout', layout);
    fixture.detectChanges();

    const btn = fixture.nativeElement.querySelector('button[aria-label="Table column settings"]') as HTMLButtonElement | null;
    expect(btn).not.toBeNull();
    layout.destroy();
  });
});
