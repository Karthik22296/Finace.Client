import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatRadioModule } from '@angular/material/radio';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { BranchOption } from '../../customer-create.component';

@Component({
  selector: 'app-step1-customer-details',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatRadioModule,
    MatDatepickerModule,
    MatIconModule,
    MatButtonModule
  ],
  templateUrl: './step1-customer-details.component.html',
  styleUrls: ['./step1-customer-details.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Step1CustomerDetailsComponent {
  @Input({ required: true }) customerForm!: FormGroup;
  @Input() branches: BranchOption[] = [];
  @Input() statesList: string[] = [];
  @Input() profilePhotoUrl: string | null = null;

  @Output() photoSelected = new EventEmitter<Event>();

  triggerPhotoUpload(fileInput: HTMLInputElement): void {
    fileInput.click();
  }
}
