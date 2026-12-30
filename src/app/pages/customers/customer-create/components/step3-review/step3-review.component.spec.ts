import { FormControl, FormGroup } from '@angular/forms';
import { Step3ReviewComponent } from './step3-review.component';

describe('Step3ReviewComponent', () => {
  it('exposes the full raw form value for the review step', () => {
    const component = new Step3ReviewComponent();
    component.customerForm = new FormGroup({
      fullName: new FormControl('Asha'),
      mobileNumber: new FormControl('9876543210')
    });

    expect(component.f).toEqual(jasmine.objectContaining({ fullName: 'Asha', mobileNumber: '9876543210' }));
  });

  it('emits edit-step events', () => {
    const component = new Step3ReviewComponent();
    const edit = jasmine.createSpy('edit');
    component.editStep.subscribe(edit);

    component.editStep.emit(2);

    expect(edit).toHaveBeenCalledWith(2);
  });
});
