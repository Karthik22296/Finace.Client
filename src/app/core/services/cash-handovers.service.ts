import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiConfiguration } from '../../../api/api-configuration';

export type CashHandoverStatus = 'Submitted' | 'Verified' | 'Discrepancy';

export interface CashHandoverResponse {
  cashHandoverId: number;
  branchId: number;
  branchName: string | null;
  collectorId: string;
  collectorName: string | null;
  businessDate: string;
  expectedCash: number;
  expectedUpi: number;
  actualCashHandedOver: number;
  varianceAmount: number;
  status: CashHandoverStatus;
  remarks: string | null;
  submittedAtUtc: string;
  verifiedBy: string | null;
  verifiedAtUtc: string | null;
}

export interface SubmitCashHandoverRequest {
  businessDate: string;
  actualCashHandedOver: number;
  remarks?: string | null;
  branchId?: number | null;
}

export interface VerifyCashHandoverRequest {
  status: Exclude<CashHandoverStatus, 'Submitted'>;
  remarks?: string | null;
}

export interface CashHandoversQuery {
  date?: string | null;
  branchId?: number | null;
  collectorId?: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class CashHandoversService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);

  private get baseUrl(): string {
    return `${this.config.rootUrl}/api/cash-handovers`;
  }

  getAll(query?: CashHandoversQuery): Observable<CashHandoverResponse[]> {
    let params = new HttpParams();
    if (query?.date?.trim()) {
      params = params.set('date', query.date.trim());
    }
    if (query?.branchId !== undefined && query?.branchId !== null && query.branchId > 0) {
      params = params.set('branchId', String(query.branchId));
    }
    if (query?.collectorId?.trim()) {
      params = params.set('collectorId', query.collectorId.trim());
    }
    return this.http.get<CashHandoverResponse[]>(this.baseUrl, { params });
  }

  submit(request: SubmitCashHandoverRequest): Observable<CashHandoverResponse> {
    return this.http.post<CashHandoverResponse>(this.baseUrl, request);
  }

  verify(id: number, request: VerifyCashHandoverRequest): Observable<CashHandoverResponse> {
    return this.http.post<CashHandoverResponse>(`${this.baseUrl}/${id}/verify`, request);
  }
}
