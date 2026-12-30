import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
  EditCollectionAmountDialogComponent,
  EditCollectionAmountDialogData,
  EditCollectionAmountDialogResult
} from './edit-collection-amount-dialog.component';

describe('EditCollectionAmountDialogComponent', () => {
  let dialogRef: jasmine.SpyObj<MatDialogRef<EditCollectionAmountDialogComponent, EditCollectionAmountDialogResult>>;

  function setup(data: Partial<EditCollectionAmountDialogData> = {}) {
    dialogRef = jasmine.createSpyObj<MatDialogRef<EditCollectionAmountDialogComponent, EditCollectionAmountDialogResult>>(
      'MatDialogRef',
      ['close']
    );
    TestBed.configureTestingModule({
      imports: [EditCollectionAmountDialogComponent, NoopAnimationsModule],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            collectionId: 10,
            customerName: 'Asha',
            loanNumber: 'LN-010',
            currentAmount: 500,
            ...data
          } satisfies EditCollectionAmountDialogData
        }
      ]
    });
    const fixture = TestBed.createComponent(EditCollectionAmountDialogComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  it('seeds the amount control with the current amount formatted to two decimals', () => {
    const { component } = setup({ currentAmount: 500 });
    expect(component.form.controls.amount.value).toBe('500.00');
    expect(component.form.controls.amount.hasError('unchanged')).toBeTrue();
  });

  it('starts with null amount when currentAmount is zero', () => {
    const { component } = setup({ currentAmount: 0 });
    expect(component.form.controls.amount.value).toBeNull();
    expect(component.form.controls.amount.hasError('required')).toBeTrue();
  });

  it('validates positive currency format, non-zero values, unchanged amounts, and non-string input', () => {
    const { component } = setup({ currentAmount: 250 });

    component.form.controls.amount.setValue('abc');
    expect(component.form.controls.amount.hasError('invalidFormat')).toBeTrue();

    component.form.controls.amount.setValue(0);
    expect(component.form.controls.amount.hasError('minAmount')).toBeTrue();

    component.form.controls.amount.setValue(Number.NaN);
    expect(component.form.controls.amount.hasError('required')).toBeFalse();

    component.form.controls.amount.setValue({} as unknown as string);
    expect(component.form.controls.amount.valid).toBeTrue();

    component.form.controls.amount.setValue(250);
    expect(component.form.controls.amount.hasError('unchanged')).toBeTrue();

    component.form.controls.amount.setValue('325.50');
    expect(component.form.controls.amount.valid).toBeTrue();
  });

  it('marks controls touched and does not close when submitting invalid input', () => {
    const { component } = setup({ currentAmount: 250 });
    component.form.controls.reason.setValue('   ');

    component.submit();

    expect(component.form.controls.reason.touched).toBeTrue();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('closes with parsed amount and trimmed reason when valid', () => {
    const { component } = setup({ currentAmount: 250 });
    component.form.controls.amount.setValue('300.75');
    component.form.controls.reason.setValue('  Receipt corrected  ');

    component.submit();

    expect(dialogRef.close).toHaveBeenCalledWith({ amount: 300.75, reason: 'Receipt corrected' });
  });
});
