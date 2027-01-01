import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { CompanyBrandingService } from '../../../core/services/company-branding.service';

export interface CollectionReceiptDialogData {
  receiptNumber: string;
  customerName: string;
  loanNumber: string;
  amountPaid: number;
  paymentMode: string;
  collectionDate: string;
  collectorName: string;
}

@Component({
  selector: 'app-collection-receipt-dialog',
  standalone: true,
  imports: [CurrencyPipe, MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <div class="receipt-sheet">
      <div class="receipt-brand">
        @if (brandLogo()) {
          <img [src]="brandLogo()" [alt]="brandName()" class="receipt-logo" />
        }
        <h2 class="receipt-company">{{ brandName() }}</h2>
        <p class="receipt-tagline">{{ brandTagline() }}</p>
      </div>

      <div class="receipt-divider"></div>

      <h3 class="receipt-heading">Payment Receipt</h3>

      <dl class="receipt-grid">
        <dt>Receipt #</dt>
        <dd class="tabular-nums">{{ data.receiptNumber }}</dd>

        <dt>Date</dt>
        <dd class="tabular-nums">{{ data.collectionDate }}</dd>

        <dt>Customer</dt>
        <dd>{{ data.customerName }}</dd>

        <dt>Loan No.</dt>
        <dd class="tabular-nums">{{ data.loanNumber }}</dd>

        <dt>Payment Mode</dt>
        <dd>{{ data.paymentMode }}</dd>

        <dt>Collected By</dt>
        <dd>{{ data.collectorName }}</dd>
      </dl>

      <div class="receipt-divider"></div>

      <div class="receipt-total">
        <span>Amount Received</span>
        <strong class="tabular-nums">{{ data.amountPaid | currency:'INR':'symbol':'1.2-2' }}</strong>
      </div>

      <p class="receipt-footer">Thank you for your payment.</p>
    </div>

    <mat-dialog-actions align="end" class="receipt-actions no-print">
      <button mat-button type="button" mat-dialog-close>Close</button>
      <a
        mat-stroked-button
        [href]="whatsAppShareUrl()"
        target="_blank"
        rel="noopener noreferrer">
        <mat-icon aria-hidden="true">share</mat-icon>
        WhatsApp
      </a>
      <button mat-flat-button color="primary" type="button" (click)="printReceipt()">
        <mat-icon aria-hidden="true">print</mat-icon>
        Print
      </button>
    </mat-dialog-actions>
  `,
  styles: [`
    .receipt-sheet {
      padding: 20px 24px 12px;
      min-width: min(340px, 80vw);
      color: var(--color-text, #111827);
    }

    .receipt-brand {
      text-align: center;
    }

    .receipt-logo {
      max-height: 44px;
      margin-bottom: 6px;
      object-fit: contain;
    }

    .receipt-company {
      margin: 0;
      font-size: 1.1rem;
      font-weight: 700;
    }

    .receipt-tagline {
      margin: 2px 0 0;
      font-size: 0.78rem;
      color: var(--color-text-secondary, #6b7280);
    }

    .receipt-divider {
      border-top: 1px dashed var(--color-border, #d1d5db);
      margin: 12px 0;
    }

    .receipt-heading {
      margin: 0 0 10px;
      text-align: center;
      font-size: 0.85rem;
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .receipt-grid {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 6px 12px;
      margin: 0;
      font-size: 0.86rem;
    }

    .receipt-grid dt {
      color: var(--color-text-secondary, #6b7280);
    }

    .receipt-grid dd {
      margin: 0;
      text-align: right;
      font-weight: 500;
    }

    .receipt-total {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: 1rem;
    }

    .receipt-total strong {
      font-size: 1.2rem;
    }

    .receipt-footer {
      margin: 12px 0 0;
      text-align: center;
      font-size: 0.78rem;
      color: var(--color-text-secondary, #6b7280);
    }

    .receipt-actions {
      padding: 8px 16px 14px;
    }

    @media print {
      .no-print {
        display: none !important;
      }

      .receipt-sheet {
        width: 80mm;
        max-width: 100%;
        padding: 4mm;
        font-family: monospace;
      }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CollectionReceiptDialogComponent {
  readonly data = inject<CollectionReceiptDialogData>(MAT_DIALOG_DATA);
  private readonly branding = inject(CompanyBrandingService);

  readonly brandLogo = computed(() => this.branding.branding().logoDataUrl);
  readonly brandName = computed(() => this.branding.branding().companyName.trim() || 'Daily Finance');
  readonly brandTagline = computed(
    () => this.branding.branding().tagline.trim() || 'Payment Receipt'
  );

  readonly whatsAppShareUrl = computed(() => {
    const lines = [
      `*${this.brandName()}* — Payment Receipt`,
      `Receipt #: ${this.data.receiptNumber}`,
      `Date: ${this.data.collectionDate}`,
      `Customer: ${this.data.customerName}`,
      `Loan: ${this.data.loanNumber}`,
      `Amount: ₹${this.data.amountPaid.toFixed(2)} (${this.data.paymentMode})`,
      `Collector: ${this.data.collectorName}`
    ];
    return `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
  });

  printReceipt(): void {
    globalThis.print();
  }
}
