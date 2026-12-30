import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ApiConfiguration } from '../../../api/api-configuration';
import { auditLogGetAll } from '../../../api/fn/audit-log/audit-log-get-all';
import { PageBreadcrumbComponent } from '../../shared/components/page-breadcrumb.component';

export interface AuditLogEntry {
  auditLogId: number;
  moduleName: string;
  actionType: string;
  recordId: string | null;
  oldValue: string | null;
  newValue: string | null;
  changedBy: string;
  changedAt: string;
  reason: string | null;
}

export interface FormattedValue {
  text: string;
  isJson: boolean;
  isEmpty: boolean;
}

export interface AuditLogRowView {
  log: AuditLogEntry;
  actionTone: ActionTone;
  changedKeysCount: number | null;
  oldVal: FormattedValue;
  newVal: FormattedValue;
}

export type ActionTone = 'success' | 'info' | 'danger' | 'neutral';

export const AUDIT_MODULE_OPTIONS: readonly string[] = [
  'Collection',
  'Loan',
  'Customer',
  'User',
  'Branch',
  'CompanyConfig',
  'License'
];

export const AUDIT_ACTION_SUGGESTIONS: readonly string[] = [
  'Create',
  'Update',
  'Verify',
  'Approve',
  'Reject',
  'Reverse',
  'Delete'
];

@Component({
  selector: 'app-audit-logs',
  standalone: true,
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    PageBreadcrumbComponent
  ],
  templateUrl: './audit-logs.component.html',
  styleUrl: './audit-logs.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AuditLogsComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly moduleOptions = AUDIT_MODULE_OPTIONS;
  readonly actionSuggestions = AUDIT_ACTION_SUGGESTIONS;
  readonly pageSize = 50;

  readonly filterForm = this.fb.nonNullable.group({
    moduleName: '',
    actionType: '',
    changedBy: '',
    fromDate: '',
    toDate: ''
  });

  readonly logs = signal<AuditLogEntry[]>([]);
  readonly isLoading = signal(false);
  readonly hasError = signal(false);
  readonly errorMessage = signal('');
  readonly page = signal(1);
  readonly expandedLogId = signal<number | null>(null);
  private readonly appliedFilters = signal(this.filterForm.getRawValue());
  private loadSub?: Subscription;
  private requestSeq = 0;

  readonly logRows = computed<AuditLogRowView[]>(() =>
    this.logs().map(log => ({
      log,
      actionTone: this.getActionTone(log.actionType),
      changedKeysCount: this.getChangedKeysCount(log),
      oldVal: this.formatValue(log.oldValue),
      newVal: this.formatValue(log.newValue)
    }))
  );

  readonly hasPrevPage = computed(() => this.page() > 1);
  readonly hasNextPage = computed(() => this.logs().length === this.pageSize);
  readonly hasActiveFilters = computed(() => {
    const f = this.appliedFilters();
    return Boolean(
      f.moduleName.trim() ||
      f.actionType.trim() ||
      f.changedBy.trim() ||
      f.fromDate ||
      f.toDate
    );
  });

  readonly rangeLabel = computed(() => {
    const count = this.logs().length;
    if (count === 0) return '0 entries';
    const start = (this.page() - 1) * this.pageSize + 1;
    const end = start + count - 1;
    return `${start}–${end}`;
  });

  ngOnInit(): void {
    this.loadLogs();
  }

  applyFilters(): void {
    this.page.set(1);
    this.expandedLogId.set(null);
    this.appliedFilters.set(this.filterForm.getRawValue());
    this.loadLogs();
  }

  resetFilters(): void {
    this.filterForm.reset({
      moduleName: '',
      actionType: '',
      changedBy: '',
      fromDate: '',
      toDate: ''
    });
    this.applyFilters();
  }

  refresh(): void {
    this.loadLogs();
  }

  previousPage(): void {
    if (!this.hasPrevPage() || this.isLoading()) return;
    this.page.update(p => p - 1);
    this.expandedLogId.set(null);
    this.loadLogs();
  }

  nextPage(): void {
    if (!this.hasNextPage() || this.isLoading()) return;
    this.page.update(p => p + 1);
    this.expandedLogId.set(null);
    this.loadLogs();
  }

  toggleExpand(auditLogId: number): void {
    this.expandedLogId.update(current => (current === auditLogId ? null : auditLogId));
  }

  getActionTone(actionType: string): ActionTone {
    const normalized = (actionType ?? '').trim().toLowerCase();
    if (normalized === 'create' || normalized === 'created' || normalized === 'approve' || normalized === 'approved') {
      return 'success';
    }
    if (normalized === 'update' || normalized === 'updated' || normalized === 'verify' || normalized === 'verified') {
      return 'info';
    }
    if (
      normalized === 'reject' ||
      normalized === 'rejected' ||
      normalized === 'reverse' ||
      normalized === 'reversed' ||
      normalized === 'delete' ||
      normalized === 'deleted'
    ) {
      return 'danger';
    }
    return 'neutral';
  }

  formatValue(value: string | null | undefined): FormattedValue {
    if (value == null || value.trim() === '') {
      return { text: 'No value recorded', isJson: false, isEmpty: true };
    }
    try {
      const parsed: unknown = JSON.parse(value);
      return { text: JSON.stringify(parsed, null, 2), isJson: true, isEmpty: false };
    } catch {
      return { text: value, isJson: false, isEmpty: false };
    }
  }

  getChangedKeysCount(log: AuditLogEntry): number | null {
    if (!log.oldValue || !log.newValue) return null;
    try {
      const oldParsed: unknown = JSON.parse(log.oldValue);
      const newParsed: unknown = JSON.parse(log.newValue);
      if (
        !oldParsed ||
        !newParsed ||
        typeof oldParsed !== 'object' ||
        typeof newParsed !== 'object' ||
        Array.isArray(oldParsed) ||
        Array.isArray(newParsed)
      ) {
        return null;
      }
      const oldRecord = oldParsed as Record<string, unknown>;
      const newRecord = newParsed as Record<string, unknown>;
      const keys = new Set([...Object.keys(oldRecord), ...Object.keys(newRecord)]);
      let changed = 0;
      keys.forEach(key => {
        if (JSON.stringify(oldRecord[key]) !== JSON.stringify(newRecord[key])) {
          changed += 1;
        }
      });
      return changed;
    } catch {
      return null;
    }
  }

  loadLogs(): void {
    this.loadSub?.unsubscribe();
    const seq = ++this.requestSeq;
    const f = this.appliedFilters();
    this.isLoading.set(true);
    this.hasError.set(false);
    this.errorMessage.set('');

    this.loadSub = auditLogGetAll(this.http, this.config.rootUrl, {
      moduleName: f.moduleName.trim() || undefined,
      actionType: f.actionType.trim() || undefined,
      changedBy: f.changedBy.trim() || undefined,
      fromDate: f.fromDate || undefined,
      toDate: f.toDate || undefined,
      page: this.page(),
      pageSize: this.pageSize
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res) => {
          void this.handleResponseBlob(res.body, seq);
        },
        error: (err: unknown) => {
          if (seq !== this.requestSeq) return;
          this.isLoading.set(false);
          this.hasError.set(true);
          this.errorMessage.set(this.extractErrorMessage(err));
        }
      });
  }

  private async handleResponseBlob(blob: Blob | null | undefined, seq: number): Promise<void> {
    try {
      if (!blob) {
        if (seq !== this.requestSeq) return;
        this.logs.set([]);
        this.isLoading.set(false);
        return;
      }
      const rawText = await blob.text();
      if (seq !== this.requestSeq) return;
      if (!rawText.trim()) {
        this.logs.set([]);
        this.isLoading.set(false);
        return;
      }
      const parsed: unknown = JSON.parse(rawText);
      if (seq !== this.requestSeq) return;
      if (Array.isArray(parsed)) {
        this.logs.set(parsed as AuditLogEntry[]);
      } else {
        this.logs.set([]);
      }
      this.isLoading.set(false);
    } catch {
      if (seq !== this.requestSeq) return;
      this.isLoading.set(false);
      this.hasError.set(true);
      this.errorMessage.set('Received an invalid audit log response from the server.');
    }
  }

  private extractErrorMessage(err: unknown): string {
    if (err instanceof HttpErrorResponse && err.status === 403) {
      return 'You do not have permission to view audit logs.';
    }
    return 'Unable to load audit logs. Please try again.';
  }
}
