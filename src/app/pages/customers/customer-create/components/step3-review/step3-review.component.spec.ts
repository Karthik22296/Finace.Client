import { FormControl, FormGroup } from '@angular/forms';
import { Step3ReviewComponent } from './step3-review.component';

describe('Step3ReviewComponent', () => {
  it('exposes the full raw form value for the review step', () => {
    const component = new Step3ReviewComponent();
    component.customerForm = new FormGroup({
      fullName: new FormControl('Asha'),
      mobileNumber: new FormControl('9876543210')
    });

    expect(component.f).toEqual({ fullName: 'Asha', mobileNumber: '9876543210' });
  });

  it('emits previous and edit-step events', () => {
    const component = new Step3ReviewComponent();
    const previous = jasmine.createSpy('previous');
    const edit = jasmine.createSpy('edit');
    component.prev.subscribe(previous);
    component.editStep.subscribe(edit);

    component.prev.emit();
    component.editStep.emit(2);

    expect(previous).toHaveBeenCalledTimes(1);
    expect(edit).toHaveBeenCalledWith(2);
  });
});
