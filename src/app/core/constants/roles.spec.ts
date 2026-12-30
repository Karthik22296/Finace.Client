import { formatRoleLabel } from './roles';

describe('formatRoleLabel', () => {
  it('formats known staff roles consistently', () => {
    expect(formatRoleLabel('SuperAdmin')).toBe('Super Admin');
    expect(formatRoleLabel('Owner')).toBe('Owner');
    expect(formatRoleLabel('Admin')).toBe('Administrator');
    expect(formatRoleLabel('Manager')).toBe('Manager');
    expect(formatRoleLabel('Accountant')).toBe('Accountant');
    expect(formatRoleLabel('Agent')).toBe('Field Agent');
  });

  it('falls back to raw value or Staff for unknown or empty roles', () => {
    expect(formatRoleLabel('CustomRole')).toBe('CustomRole');
    expect(formatRoleLabel('')).toBe('Staff');
    expect(formatRoleLabel(null)).toBe('Staff');
    expect(formatRoleLabel(undefined)).toBe('Staff');
  });
});
