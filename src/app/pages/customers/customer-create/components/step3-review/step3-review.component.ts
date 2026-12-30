import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormGroup } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { UploadedFile, AdditionalDocItem } from '../../customer-create.component';

export interface CustomerFormReviewValue {
  customerType: string | null;
  title: string | null;
  fullName: string | null;
  dateOfBirth: Date | null;
  gender: string | null;
  mobilePrefix: string | null;
  mobileNumber: string | null;
  alternatePrefix: string | null;
  alternateNumber: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  branchId: number | null;
  idType: string | null;
  idNumber: string | null;
}

@Component({
  selector: 'app-step3-review',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatButtonModule
  ],
  templateUrl: './step3-review.component.html',
  styleUrls: ['./step3-review.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class Step3ReviewComponent {
  @Input({ required: true }) customerForm!: FormGroup;
  @Input() selectedBranchName = '';
  @Input() idProofFile: UploadedFile | null = null;
  @Input() additionalDocs: AdditionalDocItem[] = [];
  @Input() profilePhotoUrl: string | null = null;

  @Output() editStep = new EventEmitter<number>();

  get f(): CustomerFormReviewValue {
    return this.customerForm.getRawValue() as CustomerFormReviewValue;
  }
}
