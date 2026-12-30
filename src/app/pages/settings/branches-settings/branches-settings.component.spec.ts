import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ApiConfiguration } from '../../../../api/api-configuration';
import { ToastService } from '../../../core/services/toast.service';
import { BranchResponse, BranchesSettingsComponent } from './branches-settings.component';

function jsonBlob(payload: unknown): Blob {
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

async function flushAsync(): Promise<void> {
  await Promise.resolve();
  await new Promise(resolve => setTimeout(resolve, 60));
}

describe('BranchesSettingsComponent', () => {
  const rootUrl = 'https://api.example.test';
  let http: HttpTestingController;
  let toast: jasmine.SpyObj<ToastService>;
  let component: BranchesSettingsComponent;
  let fixture: ReturnType<typeof TestBed.createComponent<BranchesSettingsComponent>>;

  const mockBranches: BranchResponse[] = [
    { branchId: 1, branchName: 'Madurai Main', place: 'Anna Nagar', isActive: true, createdAt: '2026-01-10T00:00:00Z' },
    { branchId: 2, branchName: 'Salem West', place: 'Five Roads', isActive: false, createdAt: '2026-02-12T00:00:00Z' }
  ];

  beforeEach(async () => {
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);

    await TestBed.configureTestingModule({
      imports: [BranchesSettingsComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: ToastService, useValue: toast }
      ]
    }).compileComponents();

    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(BranchesSettingsComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => http.verify());

  it('loads branches and computes counts and filters', async () => {
    component.ngOnInit();
    http.expectOne(`${rootUrl}/api/branches`).flush(jsonBlob(mockBranches));
    await flushAsync();

    expect(component.loading()).toBeFalse();
    expect(component.branches().length).toBe(2);
    expect(component.activeCount()).toBe(1);
    expect(component.inactiveCount()).toBe(1);

    component.onStatusFilterChange('active');
    expect(component.filteredBranches().map(b => b.branchName)).toEqual(['Madurai Main']);

    component.onStatusFilterChange('all');
    component.searchTerm.set('five');
    expect(component.filteredBranches().map(b => b.branchName)).toEqual(['Salem West']);
  });

  it('sets loadError when loading branches fails', async () => {
    component.loadBranches();
    http.expectOne(`${rootUrl}/api/branches`).flush(jsonBlob({ message: 'DB down' }), {
      status: 500,
      statusText: 'Server Error'
    });
    await flushAsync();

    expect(component.loading()).toBeFalse();
    expect(component.loadError()).toBe('DB down');
  });

  it('validates and creates a new branch', async () => {
    component.openCreateForm();
    component.saveBranch();
    expect(toast.error).toHaveBeenCalledWith('Please enter a branch name and place.');

    component.branchForm.setValue({ branchName: 'Trichy Central', place: 'Thillai Nagar', isActive: true });
    component.saveBranch();

    const created: BranchResponse = {
      branchId: 3,
      branchName: 'Trichy Central',
      place: 'Thillai Nagar',
      isActive: true,
      createdAt: '2026-12-30T00:00:00Z'
    };
    const req = http.expectOne(`${rootUrl}/api/branches`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ branchName: 'Trichy Central', place: 'Thillai Nagar' });
    req.flush(jsonBlob(created));
    await flushAsync();

    expect(component.formOpen()).toBeFalse();
    expect(component.branches().some(b => b.branchId === 3)).toBeTrue();
    expect(toast.success).toHaveBeenCalledWith('Branch "Trichy Central" created.');
  });

  it('edits and updates an existing branch', async () => {
    component.branches.set([...mockBranches]);
    component.openEditForm(mockBranches[0]);
    expect(component.isEditing()).toBeTrue();

    component.branchForm.patchValue({ branchName: 'Madurai Central', place: 'KK Nagar', isActive: true });
    component.saveBranch();

    const updated: BranchResponse = { ...mockBranches[0], branchName: 'Madurai Central', place: 'KK Nagar' };
    const req = http.expectOne(`${rootUrl}/api/branches/1`);
    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual({ branchName: 'Madurai Central', place: 'KK Nagar', isActive: true });
    req.flush(jsonBlob(updated));
    await flushAsync();

    expect(component.branches()[0].branchName).toBe('Madurai Central');
    expect(component.formOpen()).toBeFalse();
    expect(toast.success).toHaveBeenCalledWith('Branch "Madurai Central" updated.');
  });

  it('confirms and deactivates a branch', async () => {
    component.branches.set([...mockBranches]);
    component.requestDeactivate(1);
    expect(component.confirmingDeactivateId()).toBe(1);

    component.confirmDeactivate(mockBranches[0]);
    const req = http.expectOne(`${rootUrl}/api/branches/1`);
    expect(req.request.method).toBe('DELETE');
    req.flush(jsonBlob(null));
    await flushAsync();

    expect(component.branches()[0].isActive).toBeFalse();
    expect(component.confirmingDeactivateId()).toBeNull();
    expect(toast.success).toHaveBeenCalledWith('Branch "Madurai Main" deactivated.');
  });
});
