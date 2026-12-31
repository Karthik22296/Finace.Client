import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
  ResetStaffPasswordDialogComponent,
  ResetStaffPasswordDialogData,
  ResetStaffPasswordDialogResult
} from './reset-staff-password-dialog.component';

describe('ResetStaffPasswordDialogComponent', () => {
  let dialogRef: jasmine.SpyObj<MatDialogRef<ResetStaffPasswordDialogComponent, ResetStaffPasswordDialogResult>>;
  let component: ResetStaffPasswordDialogComponent;

  const dialogData: ResetStaffPasswordDialogData = {
    userId: 'u-2',
    fullName: 'Arun Kumar',
    email: 'arun@finance.test'
  };

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj<MatDialogRef<ResetStaffPasswordDialogComponent, ResetStaffPasswordDialogResult>>(
      'MatDialogRef',
      ['close']
    );

    await TestBed.configureTestingModule({
      imports: [ResetStaffPasswordDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: MAT_DIALOG_DATA, useValue: dialogData },
        { provide: MatDialogRef, useValue: dialogRef }
      ]
    }).compileComponents();

    const fixture = TestBed.createComponent(ResetStaffPasswordDialogComponent);
    component = fixture.componentInstance;
  });

  it('requires minimum 6 characters and matching confirmation password', () => {
    component.form.setValue({ newPassword: '123', confirmPassword: '123', reason: '' });
    expect(component.form.controls.newPassword.hasError('minlength')).toBeTrue();
    component.submit();
    expect(dialogRef.close).not.toHaveBeenCalled();

    component.form.setValue({ newPassword: 'password123', confirmPassword: 'different', reason: '' });
    expect(component.form.hasError('passwordMismatch')).toBeTrue();
    component.submit();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('toggles password visibility and closes with trimmed reason on valid submit', () => {
    expect(component.showPassword()).toBeFalse();
    component.togglePasswordVisibility();
    expect(component.showPassword()).toBeTrue();

    component.form.setValue({
      newPassword: 'password123',
      confirmPassword: 'password123',
      reason: '  Forgot password  '
    });
    component.submit();

    expect(dialogRef.close).toHaveBeenCalledWith({
      newPassword: 'password123',
      reason: 'Forgot password'
    });
  });

  it('closes with null reason when reason is blank', () => {
    component.form.setValue({
      newPassword: 'password123',
      confirmPassword: 'password123',
      reason: '   '
    });
    component.submit();

    expect(dialogRef.close).toHaveBeenCalledWith({
      newPassword: 'password123',
      reason: null
    });
  });
});
