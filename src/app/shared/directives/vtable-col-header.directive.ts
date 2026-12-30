import { Directive, ElementRef, OnDestroy, OnInit, Renderer2, inject, input } from '@angular/core';
import { TableLayoutController } from '../utils/table-layout-controller';

@Directive({
  selector: '[appVtableColHeader]',
  standalone: true,
  host: {
    '[style.order]': 'layout().orderOf(colKey())',
    '[style.display]': 'layout().isHidden(colKey()) ? "none" : null',
    '[class.vtable-th--draggable]': '!layout().isFixed(colKey())',
    '[class.is-dragging]': 'layout().isDragging(colKey())',
    '[class.is-drop-target]': 'layout().isDropTarget(colKey())',
    '[attr.draggable]': 'layout().isFixed(colKey()) ? null : "true"',
    '(dragstart)': 'layout().onDragStart(colKey(), $event)',
    '(dragover)': 'layout().onDragOver(colKey(), $event)',
    '(dragleave)': 'layout().onDragLeave(colKey())',
    '(drop)': 'layout().onDrop(colKey(), $event)',
    '(dragend)': 'layout().onDragEnd()'
  }
})
export class VtableColHeaderDirective implements OnInit, OnDestroy {
  readonly layout = input.required<TableLayoutController>({ alias: 'appVtableColHeader' });
  readonly colKey = input.required<string>();

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private resizerEl: HTMLElement | null = null;
  private unlistenPointerDown: (() => void) | null = null;
  private unlistenDblClick: (() => void) | null = null;

  ngOnInit(): void {
    const key = this.colKey();
    if (this.layout().isFixed(key)) {
      return;
    }

    const resizer = this.renderer.createElement('span') as HTMLElement;
    this.renderer.addClass(resizer, 'vtable-col-resizer');
    this.renderer.setAttribute(resizer, 'role', 'separator');
    this.renderer.setAttribute(resizer, 'aria-orientation', 'vertical');
    this.renderer.setAttribute(resizer, 'aria-label', 'Resize column');

    this.unlistenPointerDown = this.renderer.listen(resizer, 'pointerdown', (event: PointerEvent) => {
      this.layout().onResizeStart(this.colKey(), event);
    });
    this.unlistenDblClick = this.renderer.listen(resizer, 'dblclick', (event: Event) => {
      this.layout().resetColumnWidth(this.colKey(), event);
    });

    this.renderer.appendChild(this.el.nativeElement, resizer);
    this.resizerEl = resizer;
  }

  ngOnDestroy(): void {
    this.unlistenPointerDown?.();
    this.unlistenDblClick?.();
    if (this.resizerEl && this.resizerEl.parentNode) {
      this.renderer.removeChild(this.resizerEl.parentNode, this.resizerEl);
    }
  }
}
