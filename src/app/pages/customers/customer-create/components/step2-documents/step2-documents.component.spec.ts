import { FormControl, FormGroup } from '@angular/forms';
import { Step2DocumentsComponent } from './step2-documents.component';

describe('Step2DocumentsComponent', () => {
  let component: Step2DocumentsComponent;

  beforeEach(() => {
    component = new Step2DocumentsComponent();
    component.customerForm = new FormGroup({
      idType: new FormControl('AADHAAR'),
      idNumber: new FormControl('123456789012')
    });
  });

  it('reports the ID field and upload states', () => {
    expect(component.isIdTypeSelected).toBeTrue();
    expect(component.isIdNumberEntered).toBeTrue();
    expect(component.isIdProofUploaded).toBeFalse();
    expect(component.isPhotoUploaded).toBeFalse();

    component.customerForm.patchValue({ idType: '', idNumber: '' });
    expect(component.isIdTypeSelected).toBeFalse();
    expect(component.isIdNumberEntered).toBeFalse();

    component.idProofFile = { name: 'id.png', rawFile: new File(['id'], 'id.png') } as never;
    component.profilePhotoUrl = 'blob:photo';
    expect(component.isIdProofUploaded).toBeTrue();
    expect(component.isPhotoUploaded).toBeTrue();
  });

  it('emits all document-step events with their payloads', () => {
    const next = jasmine.createSpy('next');
    const prev = jasmine.createSpy('prev');
    const toggle = jasmine.createSpy('toggleIdNumber');
    const selected = jasmine.createSpy('idProofSelected');
    const remove = jasmine.createSpy('removeIdProof');
    const added = jasmine.createSpy('additionalDocSelected');
    const addAnother = jasmine.createSpy('addAnotherDoc');
    const removeAdditional = jasmine.createSpy('removeAdditionalDoc');
    const photo = jasmine.createSpy('photoSelected');
    component.next.subscribe(next);
    component.prev.subscribe(prev);
    component.toggleIdNumber.subscribe(toggle);
    component.idProofSelected.subscribe(selected);
    component.removeIdProof.subscribe(remove);
    component.additionalDocSelected.subscribe(added);
    component.addAnotherDoc.subscribe(addAnother);
    component.removeAdditionalDoc.subscribe(removeAdditional);
    component.photoSelected.subscribe(photo);

    const event = new Event('change');
    component.next.emit();
    component.prev.emit();
    component.toggleIdNumber.emit();
    component.idProofSelected.emit(event);
    component.removeIdProof.emit();
    component.onAdditionalDocSelectedInternal(event, 2);
    component.addAnotherDoc.emit();
    component.removeAdditionalDoc.emit(2);
    component.photoSelected.emit(event);

    expect(next).toHaveBeenCalled();
    expect(prev).toHaveBeenCalled();
    expect(toggle).toHaveBeenCalled();
    expect(selected).toHaveBeenCalledWith(event);
    expect(remove).toHaveBeenCalled();
    expect(added).toHaveBeenCalledWith({ event, index: 2 });
    expect(addAnother).toHaveBeenCalled();
    expect(removeAdditional).toHaveBeenCalledWith(2);
    expect(photo).toHaveBeenCalledWith(event);
  });

  it('delegates upload activation to the file input', () => {
    const input = document.createElement('input');
    const click = spyOn(input, 'click');
    component.triggerUpload(input);
    expect(click).toHaveBeenCalled();
  });
});
