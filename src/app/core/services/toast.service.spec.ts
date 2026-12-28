import { TestBed } from '@angular/core/testing';
import { MatSnackBar } from '@angular/material/snack-bar';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;
  let snackBar: jasmine.SpyObj<MatSnackBar>;

  beforeEach(() => {
    snackBar = jasmine.createSpyObj<MatSnackBar>('MatSnackBar', ['open']);
    TestBed.configureTestingModule({ providers: [ToastService, { provide: MatSnackBar, useValue: snackBar }] });
    service = TestBed.inject(ToastService);
  });

  it('opens a success notification with the configured presentation', () => {
    service.success('Saved');
    expect(snackBar.open).toHaveBeenCalledWith('Saved', 'Close', jasmine.objectContaining({
      duration: 10000,
      horizontalPosition: 'center',
      verticalPosition: 'top',
      panelClass: ['success-snackbar']
    }));
  });

  it('opens an error notification with the configured presentation', () => {
    service.error('Failed');
    expect(snackBar.open).toHaveBeenCalledWith('Failed', 'Close', jasmine.objectContaining({
      duration: 10000,
      horizontalPosition: 'center',
      verticalPosition: 'top',
      panelClass: ['error-snackbar']
    }));
  });
});
