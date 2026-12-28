import * as SharedPipes from './index';
import { CustomerCodePipe } from './customer-code.pipe';
import { PhoneFormatPipe } from './phone-format.pipe';

describe('shared pipe exports', () => {
  it('exports the customer code and phone formatting pipes', () => {
    expect(SharedPipes.CustomerCodePipe).toBe(CustomerCodePipe);
    expect(SharedPipes.PhoneFormatPipe).toBe(PhoneFormatPipe);
  });
});
