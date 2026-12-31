import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { ApiConfiguration } from '../../../api/api-configuration';

export interface RouteResponse {
  collectionRouteId: number;
  routeName: string;
  areaDescription: string | null;
  branchId: number;
  branchName: string | null;
  assignedAgentId: string | null;
  assignedAgentName: string | null;
  isActive: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface CreateRouteRequest {
  routeName: string;
  areaDescription: string | null;
  branchId: number | null;
  assignedAgentId: string | null;
}

export interface AssignRouteAgentRequest {
  assignedAgentId: string | null;
}

export interface RouteCoverResponse {
  routeCoverAssignmentId: number;
  collectionRouteId: number;
  routeName: string | null;
  branchId: number;
  coverAgentId: string;
  coverAgentName: string | null;
  startDate: string;
  endDate: string;
  reason: string | null;
  assignedBy: string;
  createdAtUtc: string;
}

export interface CreateRouteCoverRequest {
  collectionRouteId: number;
  coverAgentId: string;
  startDate: string;
  endDate: string;
  reason: string | null;
}

export interface RouteCoversQuery {
  routeId?: number | null;
  branchId?: number | null;
  activeOn?: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class RoutesService {
  private readonly http = inject(HttpClient);
  private readonly config = inject(ApiConfiguration);

  private get baseUrl(): string {
    return `${this.config.rootUrl}/api/routes`;
  }

  getRoutes(branchId?: number | null, includeInactive = false): Observable<RouteResponse[]> {
    let params = new HttpParams();
    if (branchId !== undefined && branchId !== null && branchId > 0) {
      params = params.set('branchId', String(branchId));
    }
    if (includeInactive) {
      params = params.set('includeInactive', 'true');
    }
    return this.http.get<RouteResponse[]>(this.baseUrl, { params });
  }

  createRoute(request: CreateRouteRequest): Observable<RouteResponse> {
    return this.http.post<RouteResponse>(this.baseUrl, request);
  }

  assignAgent(routeId: number, assignedAgentId: string | null): Observable<RouteResponse> {
    const body: AssignRouteAgentRequest = { assignedAgentId };
    return this.http.put<RouteResponse>(`${this.baseUrl}/${routeId}/assign`, body);
  }

  getCovers(query?: RouteCoversQuery): Observable<RouteCoverResponse[]> {
    let params = new HttpParams();
    if (query?.routeId !== undefined && query?.routeId !== null && query.routeId > 0) {
      params = params.set('routeId', String(query.routeId));
    }
    if (query?.branchId !== undefined && query?.branchId !== null && query.branchId > 0) {
      params = params.set('branchId', String(query.branchId));
    }
    if (query?.activeOn?.trim()) {
      params = params.set('activeOn', query.activeOn.trim());
    }
    return this.http.get<RouteCoverResponse[]>(`${this.baseUrl}/covers`, { params });
  }

  createCover(request: CreateRouteCoverRequest): Observable<RouteCoverResponse> {
    return this.http.post<RouteCoverResponse>(`${this.baseUrl}/covers`, request);
  }

  deleteCover(coverId: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/covers/${coverId}`);
  }
}
