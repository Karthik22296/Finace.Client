import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../core/services/auth.service';
import { TableColumnDef, TableLayoutService } from '../../core/services/table-layout.service';
import { TableLayoutController } from './table-layout-controller';

describe('TableLayoutController', () => {
  const defs: readonly TableColumnDef[] = [
    { key: 'index', defaultWidth: 48, fixed: true },
    { key: 'loan', label: 'Loan', defaultWidth: 120, minWidth: 80 },
    { key: 'customer', label: 'Customer', defaultWidth: 220, minWidth: 120 },
    { key: 'actions', defaultWidth: 52, hideable: false }
  ];

  let service: TableLayoutService;
  let controller: TableLayoutController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthService, useValue: { currentUser: signal({ id: 'u1' }) } }
      ]
    });
    service = TestBed.inject(TableLayoutService);
    controller = new TableLayoutController('test-table', defs, service);
  });

  afterEach(() => {
    controller.destroy();
    localStorage.clear();
  });

  it('reorders non-fixed columns and persists per user', () => {
    expect(controller.gridCols()).toBe('48px 120px minmax(220px, 1fr) 52px');
    expect(controller.minTableWidth()).toBe('440px');
    expect(controller.isCustomized()).toBeFalse();

    controller.moveColumn('customer', 'loan');
    expect(controller.order()).toEqual(['index', 'customer', 'loan', 'actions']);
    expect(controller.orderOf('customer')).toBe(1);
    expect(controller.orderOf('loan')).toBe(2);
    expect(controller.gridCols()).toBe('48px 220px minmax(120px, 1fr) 52px');
    expect(controller.isCustomized()).toBeTrue();

    // Fixed column cannot move, actions column CAN move to 1st!
    controller.moveColumn('index', 'loan');
    expect(controller.order()).toEqual(['index', 'customer', 'loan', 'actions']);
    controller.moveColumn('actions', 'index');
    expect(controller.order()).toEqual(['index', 'customer', 'loan', 'actions']);
    controller.moveColumn('actions', 'customer');
    expect(controller.order()).toEqual(['index', 'actions', 'customer', 'loan']);

    // Reload picks up saved state
    const reloaded = new TableLayoutController('test-table', defs, service);
    expect(reloaded.order()).toEqual(['index', 'actions', 'customer', 'loan']);
    reloaded.destroy();
  });

  it('toggles column visibility while keeping at least one toggleable column visible', () => {
    controller.toggleColumn('loan');
    expect(controller.isHidden('loan')).toBeTrue();
    expect(controller.gridCols()).toBe('48px minmax(220px, 1fr) 52px');
    expect(controller.isCustomized()).toBeTrue();

    // Cannot hide the last visible toggleable column
    controller.toggleColumn('customer');
    expect(controller.isHidden('customer')).toBeFalse();

    // Re-show loan
    controller.toggleColumn('loan');
    expect(controller.isHidden('loan')).toBeFalse();
  });

  it('resizes a column via pointer events, clamps, persists, and resets', () => {
    const startEvent = {
      clientX: 100,
      preventDefault: jasmine.createSpy('preventDefault'),
      stopPropagation: jasmine.createSpy('stopPropagation')
    } as unknown as PointerEvent;

    controller.onResizeStart('loan', startEvent);
    window.dispatchEvent(new PointerEvent('pointermove', { clientX: 160 }));
    expect(controller.widths()['loan']).toBe(180);
    window.dispatchEvent(new PointerEvent('pointerup'));

    expect(service.load('test-table', defs).widths['loan']).toBe(180);
    expect(controller.minTableWidth()).toBe('500px');

    // Reset single column width
    controller.resetColumnWidth('loan');
    expect(controller.widths()['loan']).toBe(120);

    // Reset all restores defaults and clears storage
    controller.moveColumn('customer', 'loan');
    controller.resetAll();
    expect(controller.order()).toEqual(['index', 'loan', 'customer', 'actions']);
    expect(controller.isCustomized()).toBeFalse();
  });

  it('handles HTML5 drag-and-drop reorder events and ignores fixed columns', () => {
    const transferData: Record<string, string> = {};
    const makeDragEvent = (): DragEvent =>
      ({
        preventDefault: jasmine.createSpy('preventDefault'),
        dataTransfer: {
          effectAllowed: '',
          dropEffect: '',
          setData: (k: string, v: string) => { transferData[k] = v; },
          getData: (k: string) => transferData[k] ?? ''
        }
      }) as unknown as DragEvent;

    // Fixed column drag prevented
    const fixedStart = makeDragEvent();
    controller.onDragStart('index', fixedStart);
    expect(fixedStart.preventDefault).toHaveBeenCalled();
    expect(controller.draggingKey()).toBeNull();

    // Valid drag reorder
    controller.onDragStart('customer', makeDragEvent());
    expect(controller.isDragging('customer')).toBeTrue();

    const overEvent = makeDragEvent();
    controller.onDragOver('loan', overEvent);
    expect(overEvent.preventDefault).toHaveBeenCalled();
    expect(controller.isDropTarget('loan')).toBeTrue();

    controller.onDragLeave('loan');
    expect(controller.isDropTarget('loan')).toBeFalse();

    controller.onDragOver('loan', makeDragEvent());
    controller.onDrop('loan', makeDragEvent());
    expect(controller.order()).toEqual(['index', 'customer', 'loan', 'actions']);
    expect(controller.draggingKey()).toBeNull();
    expect(controller.dropTargetKey()).toBeNull();

    // Drag end clears active flags
    controller.onDragStart('loan', makeDragEvent());
    controller.onDragEnd();
    expect(controller.draggingKey()).toBeNull();
  });
});
