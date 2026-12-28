import { TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { RejectCollectionDialogComponent } from './reject-collection-dialog.component';

describe('RejectCollectionDialogComponent', () => {
  let dialogRef: jasmine.SpyObj<MatDialogRef<RejectCollectionDialogComponent>>;
  let fixture: ReturnType<typeof TestBed.createComponent<RejectCollectionDialogComponent>>;
  let component: RejectCollectionDialogComponent;

  beforeEach(() => {
    dialogRef = jasmine.createSpyObj<MatDialogRef<RejectCollectionDialogComponent>>('MatDialogRef', ['close']);
    TestBed.configureTestingModule({
      imports: [RejectCollectionDialogComponent],
      providers: [{ provide: MatDialogRef, useValue: dialogRef }]
    });
    fixture = TestBed.createComponent(RejectCollectionDialogComponent);
    component = fixture.componentInstance;
  });

  it('requires a reason and rejects whitespace-only values', () => {
    expect(component.form.invalid).toBeTrue();
    component.form.controls.reason.setValue('   ');
    expect(component.form.controls.reason.hasError('pattern')).toBeTrue();

    component.submit();

    expect(component.form.controls.reason.touched).toBeTrue();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('closes with a trimmed rejection reason when valid', () => {
    component.form.controls.reason.setValue('  Customer signature mismatch  ');
    expect(component.form.valid).toBeTrue();

    component.submit();

    expect(dialogRef.close).toHaveBeenCalledWith('Customer signature mismatch');
  });

  it('enforces the maximum rejection reason length', () => {
    component.form.controls.reason.setValue('x'.repeat(501));
    expect(component.form.controls.reason.hasError('maxlength')).toBeTrue();
    component.submit();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
