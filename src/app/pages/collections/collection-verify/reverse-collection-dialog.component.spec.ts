import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ApiConfiguration } from '../../../../api/api-configuration';
import {
  ReverseCollectionDialogComponent,
  ReverseCollectionDialogData
} from './reverse-collection-dialog.component';

describe('ReverseCollectionDialogComponent', () => {
  const rootUrl = 'https://api.example.test';
  let http: HttpTestingController;
  let dialogRef: jasmine.SpyObj<MatDialogRef<ReverseCollectionDialogComponent, boolean>>;

  function setup(overrides: Partial<ReverseCollectionDialogData> = {}) {
    dialogRef = jasmine.createSpyObj<MatDialogRef<ReverseCollectionDialogComponent, boolean>>(
      'MatDialogRef',
      ['close']
    );

    TestBed.configureTestingModule({
      imports: [ReverseCollectionDialogComponent, NoopAnimationsModule],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiConfiguration, useValue: { rootUrl } },
        { provide: MatDialogRef, useValue: dialogRef },
        {
          provide: MAT_DIALOG_DATA,
          useValue: {
            collectionId: 99,
            collectionCode: 'COL-099',
            customerName: 'Asha Kumar',
            loanNumber: 'LN-020',
            amountPaid: 500,
            ...overrides
          } satisfies ReverseCollectionDialogData
        }
      ]
    });
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(ReverseCollectionDialogComponent);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance };
  }

  afterEach(() => http.verify());

  it('requires a non-empty reason between 3 and 300 trimmed characters', () => {
    const { component } = setup();
    expect(component.form.invalid).toBeTrue();

    component.form.controls.reason.setValue('   ');
    expect(component.form.controls.reason.hasError('pattern')).toBeTrue();

    component.form.controls.reason.setValue('  ab  ');
    expect(component.form.controls.reason.hasError('trimmedMinLength')).toBeTrue();

    component.form.controls.reason.setValue('x'.repeat(301));
    expect(component.form.controls.reason.hasError('maxlength')).toBeTrue();

    component.submit();
    expect(component.form.controls.reason.touched).toBeTrue();
    http.expectNone(`${rootUrl}/api/collections/99/reverse`);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it('tracks live reason character length', () => {
    const { component } = setup();
    expect(component.reasonLength()).toBe(0);

    component.form.controls.reason.setValue('Duplicate entry');
    expect(component.reasonLength()).toBe(15);
  });

  it('explains the immutable offsetting ledger entry in the dialog template', () => {
    const { fixture } = setup();
    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text).toContain('immutable offsetting ledger entry');
  });

  it('posts the trimmed reason to the reverse endpoint and closes with true on success', () => {
    const { component } = setup();
    component.form.controls.reason.setValue('  Duplicate cash receipt posted  ');

    component.submit();

    const req = http.expectOne(`${rootUrl}/api/collections/99/reverse`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ reason: 'Duplicate cash receipt posted' });
    req.flush({ message: 'Collection reversed with immutable ledger entry.' });

    expect(dialogRef.close).toHaveBeenCalledWith(true);
    expect(component.isSaving()).toBeFalse();
  });

  it('shows the server error message inline when reversal fails', () => {
    const { component } = setup();
    component.form.controls.reason.setValue('Wrong loan account');

    component.submit();

    const req = http.expectOne(`${rootUrl}/api/collections/99/reverse`);
    req.flush({ error: 'This collection has already been reversed.' }, {
      status: 400,
      statusText: 'Bad Request'
    });

    expect(component.errorMessage()).toBe('This collection has already been reversed.');
    expect(component.isSaving()).toBeFalse();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
