import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/services/auth.service';
import { TableColumnDef, TableLayoutService } from '../../core/services/table-layout.service';
import { TableLayoutController } from '../utils/table-layout-controller';
import { VtableColHeaderDirective } from './vtable-col-header.directive';

const DEFS: readonly TableColumnDef[] = [
  { key: 'index', defaultWidth: 48, fixed: true },
  { key: 'name', defaultWidth: 180, minWidth: 90 }
];

@Component({
  standalone: true,
  imports: [VtableColHeaderDirective],
  template: `
    <div id="fixed" [appVtableColHeader]="layout" colKey="index"></div>
    <div id="movable" [appVtableColHeader]="layout" colKey="name"></div>
  `
})
class TestHostComponent {
  readonly layout: TableLayoutController;

  constructor(service: TableLayoutService) {
    this.layout = new TableLayoutController('dir-test', DEFS, service);
  }
}

describe('VtableColHeaderDirective', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [TestHostComponent],
      providers: [
        { provide: AuthService, useValue: { currentUser: signal({ id: 'u1' }) } }
      ]
    }).compileComponents();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('adds draggable attributes and resize handle only for non-fixed columns', () => {
    const fixture = TestBed.createComponent(TestHostComponent);
    fixture.detectChanges();

    const fixedEl = fixture.nativeElement.querySelector('#fixed') as HTMLElement;
    const movableEl = fixture.nativeElement.querySelector('#movable') as HTMLElement;

    expect(fixedEl.getAttribute('draggable')).toBeNull();
    expect(fixedEl.querySelector('.vtable-col-resizer')).toBeNull();

    expect(movableEl.getAttribute('draggable')).toBe('true');
    const resizer = movableEl.querySelector('.vtable-col-resizer') as HTMLElement;
    expect(resizer).not.toBeNull();

    const layout = fixture.componentInstance.layout;
    spyOn(layout, 'onResizeStart');
    spyOn(layout, 'resetColumnWidth');

    resizer.dispatchEvent(new PointerEvent('pointerdown', { clientX: 100 }));
    resizer.dispatchEvent(new MouseEvent('dblclick'));
    expect(layout.onResizeStart).toHaveBeenCalled();
    expect(layout.resetColumnWidth).toHaveBeenCalled();

    fixture.destroy();
    expect(movableEl.querySelector('.vtable-col-resizer')).toBeNull();
  });
});
