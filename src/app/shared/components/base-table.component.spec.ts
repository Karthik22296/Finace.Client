import { TestBed } from '@angular/core/testing';
import { MatPaginator, MatPaginatorModule } from '@angular/material/paginator';
import { BaseTableComponent } from './base-table.component';

class TestTableComponent extends BaseTableComponent<string> {}

describe('BaseTableComponent', () => {
  let component: TestTableComponent;

  beforeEach(() => {
    component = new TestTableComponent();
  });

  it('starts in loading state and clears errors when loading restarts', () => {
    expect(component.isLoading).toBeTrue();
    component.setError('initial failure');
    expect(component.hasError).toBeTrue();

    component.startLoading();

    expect(component.isLoading).toBeTrue();
    expect(component.hasError).toBeFalse();
    expect(component.errorMessage).toBeNull();
  });

  it('uses a string error directly', () => {
    component.setError('Unable to connect');
    expect(component.isLoading).toBeFalse();
    expect(component.hasError).toBeTrue();
    expect(component.errorMessage).toBe('Unable to connect');
  });

  it('uses a server message when one is supplied', () => {
    component.setError({ error: { message: 'Permission denied' } });
    expect(component.errorMessage).toBe('Permission denied');
  });

  it('uses the fallback for unknown and empty server errors', () => {
    component.setError({});
    expect(component.errorMessage).toBe('Failed to load data. Please check your connection and try again.');

    component.setError({ error: { message: '' } }, 'Custom fallback');
    expect(component.errorMessage).toBe('Custom fallback');
  });

  it('clears an existing error', () => {
    component.setError('failed');
    component.clearError();
    expect(component.hasError).toBeFalse();
    expect(component.errorMessage).toBeNull();
  });

  it('applies a trimmed lowercase filter to the table data source', () => {
    component.dataSource.data = ['Alice', 'BOB', 'Charlie'];
    component.dataSource.filterPredicate = (value, filter) => {
      const values = JSON.parse(filter) as Record<string, string>;
      return value.toLowerCase().includes(values['customer'] ?? '');
    };

    component.applyFilter('customer', { target: { value: '  ALI  ' } } as unknown as Event);

    expect(component.filterValues['customer']).toBe('ali');
    expect(component.dataSource.filteredData).toEqual(['Alice']);
  });
  it('resets the paginator to the first page after applying a table filter', () => {
    TestBed.configureTestingModule({ imports: [MatPaginatorModule] });
    const paginatorFixture = TestBed.createComponent(MatPaginator);
    paginatorFixture.detectChanges();
    const paginator = paginatorFixture.componentInstance;
    spyOn(paginator, 'firstPage').and.callThrough();
    component.dataSource.paginator = paginator;

    component.applyFilter('customer', { target: { value: ' alice ' } } as unknown as Event);

    expect(paginator.firstPage).toHaveBeenCalled();
    expect(component.dataSource.filter).toContain('alice');
    paginatorFixture.destroy();
  });

});
