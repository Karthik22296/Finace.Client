import { TestBed } from '@angular/core/testing';
import {
  SkeletonDetailComponent,
  SkeletonListComponent,
  SkeletonTableComponent
} from './index';

describe('Skeleton components', () => {
  it('renders SkeletonTableComponent with configurable rows, columns, and header', () => {
    const fixture = TestBed.createComponent(SkeletonTableComponent);
    fixture.componentRef.setInput('columns', 4);
    fixture.componentRef.setInput('rows', 5);
    fixture.componentRef.setInput('showHeader', true);
    fixture.componentRef.setInput('label', 'Loading customers');
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    const status = host.querySelector('[role="status"]');
    expect(status?.getAttribute('aria-busy')).toBe('true');
    expect(status?.getAttribute('aria-label')).toBe('Loading customers');
    expect(host.querySelectorAll('.skeleton-table-row--header').length).toBe(1);
    expect(host.querySelectorAll('.skeleton-table-row:not(.skeleton-table-row--header)').length).toBe(5);
    expect(host.querySelectorAll('.skeleton-table-row--header .skeleton-cell').length).toBe(4);

    fixture.componentRef.setInput('showHeader', false);
    fixture.componentRef.setInput('rows', 0);
    fixture.detectChanges();
    expect(host.querySelectorAll('.skeleton-table-row--header').length).toBe(0);
    expect(host.querySelectorAll('.skeleton-table-row').length).toBe(1);
  });

  it('renders SkeletonListComponent with configurable rows and optional avatar', () => {
    const fixture = TestBed.createComponent(SkeletonListComponent);
    fixture.componentRef.setInput('rows', 3);
    fixture.componentRef.setInput('showAvatar', true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="status"]')?.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelectorAll('.skeleton-list-row').length).toBe(3);
    expect(host.querySelectorAll('.skeleton-avatar').length).toBe(3);

    fixture.componentRef.setInput('showAvatar', false);
    fixture.detectChanges();
    expect(host.querySelectorAll('.skeleton-avatar').length).toBe(0);
  });

  it('renders SkeletonDetailComponent with configurable cards and optional KPIs', () => {
    const fixture = TestBed.createComponent(SkeletonDetailComponent);
    fixture.componentRef.setInput('cards', 2);
    fixture.componentRef.setInput('showKpis', true);
    fixture.detectChanges();

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('[role="status"]')?.getAttribute('aria-busy')).toBe('true');
    expect(host.querySelectorAll('.skeleton-kpi-grid .skeleton-card').length).toBe(4);
    expect(host.querySelectorAll('.skeleton-card-grid .skeleton-card').length).toBe(2);

    fixture.componentRef.setInput('showKpis', false);
    fixture.detectChanges();
    expect(host.querySelector('.skeleton-kpi-grid')).toBeNull();
  });
});
