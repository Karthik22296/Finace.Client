import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EodHandoverCalculatorComponent } from './eod-handover-calculator.component';
import { ToastService } from '../../core/services/toast.service';

describe('EodHandoverCalculatorComponent', () => {
  let fixture: ComponentFixture<EodHandoverCalculatorComponent>;
  let component: EodHandoverCalculatorComponent;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(async () => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    await TestBed.configureTestingModule({
      imports: [EodHandoverCalculatorComponent],
      providers: [{ provide: ToastService, useValue: toast }]
    }).compileComponents();

    fixture = TestBed.createComponent(EodHandoverCalculatorComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('calculates denomination line totals, total notes, and physical cash total', () => {
    component.onDenominationChange('n500', 4, false); // 2000
    component.onDenominationChange('n200', 3, false); // 600
    component.onDenominationChange('n100', 2, false); // 200
    component.onDenominationChange('n50', 1, false);  // 50
    component.onDenominationChange('n20', 2, false);  // 40
    component.onDenominationChange('n10', 3, false);  // 30
    component.onDenominationChange('n5', 2, false);   // 10
    component.onDenominationChange('coins', 12.5, true); // 12.50

    expect(component.totalNotesCount()).toBe(17);
    expect(component.physicalTotal()).toBe(2942.5);
  });

  it('sanitizes negative, fractional note counts, and invalid values', () => {
    component.onDenominationChange('n500', -3, false);
    component.onDenominationChange('n200', 2.9, false);
    component.onDenominationChange('n100', 'abc', false);
    component.onDenominationChange('coins', -5, true);

    const rows = component.rows();
    expect(rows.find(r => r.key === 'n500')?.count).toBe(0);
    expect(rows.find(r => r.key === 'n200')?.count).toBe(2);
    expect(rows.find(r => r.key === 'n100')?.count).toBe(0);
    expect(rows.find(r => r.key === 'coins')?.lineTotal).toBe(0);
    expect(component.physicalTotal()).toBe(400);
  });

  it('reports Balanced, Shortage, and Overage variance states accurately', () => {
    fixture.componentRef.setInput('expectedCash', 1500);
    fixture.detectChanges();

    // Balanced
    component.onDenominationChange('n500', 3, false);
    expect(component.variance()).toBe(0);
    expect(component.varianceState()).toBe('balanced');
    expect(component.varianceLabel()).toBe('Balanced');

    // Shortage
    component.onDenominationChange('n500', 2, false);
    expect(component.variance()).toBe(-500);
    expect(component.varianceAbs()).toBe(500);
    expect(component.varianceState()).toBe('shortage');
    expect(component.varianceLabel()).toBe('Shortage');

    // Overage
    component.onDenominationChange('n500', 3, false);
    component.onDenominationChange('coins', 75.25, true);
    expect(component.variance()).toBe(75.25);
    expect(component.varianceState()).toBe('overage');
    expect(component.varianceLabel()).toBe('Overage');
  });

  it('allows overriding expected cash and restores it when requested or input changes', () => {
    fixture.componentRef.setInput('expectedCash', 2000);
    fixture.detectChanges();
    expect(component.expectedAmount()).toBe(2000);
    expect(component.isExpectedOverridden()).toBeFalse();

    component.onExpectedAmountChange(2500);
    expect(component.expectedAmount()).toBe(2500);
    expect(component.isExpectedOverridden()).toBeTrue();

    component.restoreExpectedCash();
    expect(component.expectedAmount()).toBe(2000);
    expect(component.isExpectedOverridden()).toBeFalse();

    component.onExpectedAmountChange(1800);
    fixture.componentRef.setInput('expectedCash', 3200);
    fixture.detectChanges();
    expect(component.expectedAmount()).toBe(3200);
  });

  it('resets all denomination counts without altering expected cash', () => {
    fixture.componentRef.setInput('expectedCash', 1000);
    fixture.detectChanges();
    component.onDenominationChange('n500', 2, false);
    component.onDenominationChange('coins', 25, true);

    component.resetCounts();

    expect(component.physicalTotal()).toBe(0);
    expect(component.totalNotesCount()).toBe(0);
    expect(component.expectedAmount()).toBe(1000);
    expect(component.varianceState()).toBe('shortage');
  });

  it('copies a clean handover slip summary to clipboard', async () => {
    fixture.componentRef.setInput('expectedCash', 1200);
    fixture.componentRef.setInput('collectorName', 'Ravi Kumar');
    fixture.componentRef.setInput('dateRangeLabel', '2026-12-30');
    fixture.componentRef.setInput('branchLabel', 'Main');
    fixture.detectChanges();

    component.onDenominationChange('n500', 2, false);
    component.onDenominationChange('n200', 1, false);

    const writeTextSpy = jasmine.createSpy('writeText').and.returnValue(Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: writeTextSpy },
      configurable: true
    });

    await component.copySummary();

    expect(writeTextSpy).toHaveBeenCalledTimes(1);
    const copiedText = writeTextSpy.calls.mostRecent().args[0] as string;
    expect(copiedText).toContain('EOD CASH HANDOVER SLIP');
    expect(copiedText).toContain('Target: Ravi Kumar');
    expect(copiedText).toContain('Period: 2026-12-30');
    expect(copiedText).toContain('Branch: Main');
    expect(copiedText).toContain('₹500 x 2 = ₹1,000.00');
    expect(copiedText).toContain('₹200 x 1 = ₹200.00');
    expect(copiedText).toContain('Balanced');
    expect(component.copied()).toBeTrue();
    expect(toast.success).toHaveBeenCalledWith('Handover slip copied to clipboard.');
  });

  it('shows an error toast when clipboard copy fails', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: jasmine.createSpy('writeText').and.returnValue(Promise.reject(new Error('denied'))) },
      configurable: true
    });

    await component.copySummary();

    expect(component.copied()).toBeFalse();
    expect(toast.error).toHaveBeenCalledWith('Unable to copy handover slip.');
  });

  it('invokes window.print when printing the handover slip', () => {
    const printSpy = spyOn(window, 'print');
    component.printSlip();
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('emits clearCollector when switching back to all collectors', () => {
    const emitSpy = spyOn(component.clearCollector, 'emit');
    fixture.componentRef.setInput('collectorName', 'Ravi Kumar');
    fixture.componentRef.setInput('hasSelectedCollector', true);
    fixture.detectChanges();

    const button: HTMLButtonElement | null = fixture.nativeElement.querySelector('.clear-target-btn');
    expect(button).not.toBeNull();
    button?.click();
    expect(emitSpy).toHaveBeenCalledTimes(1);
  });

  it('renders variance badge text matching shortage and balanced states', () => {
    fixture.componentRef.setInput('expectedCash', 500);
    fixture.detectChanges();
    let banner = fixture.nativeElement.querySelector('.variance-banner') as HTMLElement;
    expect(banner.textContent).toContain('Shortage');

    component.onDenominationChange('n500', 1, false);
    fixture.detectChanges();
    banner = fixture.nativeElement.querySelector('.variance-banner') as HTMLElement;
    expect(banner.textContent).toContain('Balanced');
  });
});
