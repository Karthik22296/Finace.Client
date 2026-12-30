import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
  signal
} from '@angular/core';
import { CommonModule, CurrencyPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ToastService } from '../../core/services/toast.service';

export interface DenominationConfig {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly isAmountInput: boolean;
}

export interface DenominationRow extends DenominationConfig {
  readonly count: number;
  readonly lineTotal: number;
}

export type VarianceState = 'balanced' | 'shortage' | 'overage';

export const INDIAN_DENOMINATIONS: readonly DenominationConfig[] = [
  { key: 'n500', label: '₹500', value: 500, isAmountInput: false },
  { key: 'n200', label: '₹200', value: 200, isAmountInput: false },
  { key: 'n100', label: '₹100', value: 100, isAmountInput: false },
  { key: 'n50', label: '₹50', value: 50, isAmountInput: false },
  { key: 'n20', label: '₹20', value: 20, isAmountInput: false },
  { key: 'n10', label: '₹10', value: 10, isAmountInput: false },
  { key: 'n5', label: '₹5', value: 5, isAmountInput: false },
  { key: 'coins', label: 'Coins / Other', value: 1, isAmountInput: true }
];

function createEmptyCounts(): Record<string, number> {
  return {
    n500: 0,
    n200: 0,
    n100: 0,
    n50: 0,
    n20: 0,
    n10: 0,
    n5: 0,
    coins: 0
  };
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

@Component({
  selector: 'app-eod-handover-calculator',
  standalone: true,
  imports: [CommonModule, FormsModule, MatButtonModule, MatIconModule, CurrencyPipe],
  templateUrl: './eod-handover-calculator.component.html',
  styleUrl: './eod-handover-calculator.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class EodHandoverCalculatorComponent {
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private copiedTimer: ReturnType<typeof setTimeout> | null = null;

  readonly expectedCash = input<number>(0);
  readonly collectorName = input<string>('');
  readonly dateRangeLabel = input<string>('');
  readonly branchLabel = input<string>('All branches');
  readonly hasSelectedCollector = input<boolean>(false);

  readonly clearCollector = output<void>();

  readonly counts = signal<Record<string, number>>(createEmptyCounts());
  readonly expectedAmount = linkedSignal<number>(() => this.sanitizeAmount(this.expectedCash()));
  readonly copied = signal<boolean>(false);

  readonly rows = computed<DenominationRow[]>(() => {
    const current = this.counts();
    return INDIAN_DENOMINATIONS.map(denom => {
      const count = current[denom.key] ?? 0;
      const lineTotal = denom.isAmountInput ? roundCurrency(count) : roundCurrency(count * denom.value);
      return {
        ...denom,
        count,
        lineTotal
      };
    });
  });

  readonly physicalTotal = computed<number>(() =>
    roundCurrency(this.rows().reduce((sum, row) => sum + row.lineTotal, 0))
  );

  readonly totalNotesCount = computed<number>(() =>
    this.rows()
      .filter(row => !row.isAmountInput)
      .reduce((sum, row) => sum + row.count, 0)
  );

  readonly variance = computed<number>(() =>
    roundCurrency(this.physicalTotal() - this.sanitizeAmount(this.expectedAmount()))
  );

  readonly varianceAbs = computed<number>(() => Math.abs(this.variance()));

  readonly varianceState = computed<VarianceState>(() => {
    const delta = this.variance();
    if (delta === 0) return 'balanced';
    return delta < 0 ? 'shortage' : 'overage';
  });

  readonly varianceLabel = computed<string>(() => {
    const state = this.varianceState();
    if (state === 'balanced') return 'Balanced';
    return state === 'shortage' ? 'Shortage' : 'Overage';
  });

  readonly isExpectedOverridden = computed<boolean>(() =>
    roundCurrency(this.expectedAmount()) !== roundCurrency(this.sanitizeAmount(this.expectedCash()))
  );

  readonly reconciliationTargetLabel = computed<string>(() => {
    const name = this.collectorName().trim();
    return name || 'All Collectors Total';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.copiedTimer !== null) {
        clearTimeout(this.copiedTimer);
        this.copiedTimer = null;
      }
    });
  }

  onDenominationChange(key: string, rawValue: number | string | null | undefined, isAmountInput: boolean): void {
    const sanitized = isAmountInput ? this.sanitizeAmount(rawValue) : this.sanitizeCount(rawValue);
    this.counts.update(current => ({ ...current, [key]: sanitized }));
  }

  onExpectedAmountChange(rawValue: number | string | null | undefined): void {
    this.expectedAmount.set(this.sanitizeAmount(rawValue));
  }

  restoreExpectedCash(): void {
    this.expectedAmount.set(this.sanitizeAmount(this.expectedCash()));
  }

  resetCounts(): void {
    this.counts.set(createEmptyCounts());
  }

  buildSummaryText(): string {
    const formatInr = (value: number): string =>
      `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const lines: string[] = [
      'EOD CASH HANDOVER SLIP',
      '----------------------',
      `Target: ${this.reconciliationTargetLabel()}`
    ];

    const range = this.dateRangeLabel().trim();
    if (range) lines.push(`Period: ${range}`);
    if (this.branchLabel().trim()) lines.push(`Branch: ${this.branchLabel().trim()}`);

    lines.push('', 'Denomination Breakdown:');

    for (const row of this.rows()) {
      if (row.count <= 0) continue;
      if (row.isAmountInput) {
        lines.push(`  ${row.label}: ${formatInr(row.lineTotal)}`);
      } else {
        lines.push(`  ${row.label} x ${row.count} = ${formatInr(row.lineTotal)}`);
      }
    }

    if (this.physicalTotal() === 0) {
      lines.push('  (No cash denominations entered)');
    }

    const delta = this.variance();
    const deltaPrefix = delta > 0 ? '+' : delta < 0 ? '-' : '';
    const varianceText = `${this.varianceLabel()} (${deltaPrefix}${formatInr(Math.abs(delta))})`;

    lines.push(
      '',
      `Expected System Cash : ${formatInr(this.sanitizeAmount(this.expectedAmount()))}`,
      `Physical Cash Counted: ${formatInr(this.physicalTotal())}`,
      `Variance             : ${varianceText}`
    );

    return lines.join('\n');
  }

  async copySummary(): Promise<void> {
    const summary = this.buildSummaryText();
    if (!navigator.clipboard?.writeText) {
      this.toast.error('Clipboard access is unavailable in this browser.');
      return;
    }

    try {
      await navigator.clipboard.writeText(summary);
      this.copied.set(true);
      this.toast.success('Handover slip copied to clipboard.');
      if (this.copiedTimer !== null) {
        clearTimeout(this.copiedTimer);
      }
      this.copiedTimer = setTimeout(() => {
        this.copied.set(false);
        this.copiedTimer = null;
      }, 2000);
    } catch {
      this.toast.error('Unable to copy handover slip.');
    }
  }

  printSlip(): void {
    window.print();
  }

  private sanitizeCount(value: number | string | null | undefined): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return Math.floor(parsed);
  }

  private sanitizeAmount(value: number | string | null | undefined): number {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return 0;
    return roundCurrency(parsed);
  }
}
