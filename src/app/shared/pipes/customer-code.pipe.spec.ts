import { CustomerCodePipe } from './customer-code.pipe';

describe('CustomerCodePipe', () => {
  const pipe = new CustomerCodePipe();

  it('returns a placeholder for missing or zero ids', () => {
    expect(pipe.transform()).toBe('CUST-000');
    expect(pipe.transform(null)).toBe('CUST-000');
    expect(pipe.transform(0)).toBe('CUST-000');
  });

  it('pads ids to at least three digits', () => {
    expect(pipe.transform(7)).toBe('CUST-007');
    expect(pipe.transform(42)).toBe('CUST-042');
    expect(pipe.transform(1234)).toBe('CUST-1234');
  });
});
