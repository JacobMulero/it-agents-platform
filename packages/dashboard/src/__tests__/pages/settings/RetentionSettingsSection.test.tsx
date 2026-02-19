import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { RetentionSettingsSection } from '../../../pages/settings/RetentionSettingsSection.js';

afterEach(cleanup);

describe('RetentionSettingsSection', () => {
  it('should render retention input with current value', () => {
    render(<RetentionSettingsSection days={30} onSave={() => {}} />);

    const input = screen.getByLabelText(/retention/i) as HTMLInputElement;
    expect(input.value).toBe('30');
  });

  it('should show impact note', () => {
    render(<RetentionSettingsSection days={30} onSave={() => {}} />);

    expect(screen.getByText(/metrics older than 30 days/i)).toBeDefined();
  });

  it('should call onSave with new value', () => {
    const onSave = vi.fn();
    render(<RetentionSettingsSection days={30} onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/retention/i), { target: { value: '60' } });
    fireEvent.click(screen.getByText(/save changes/i));

    expect(onSave).toHaveBeenCalledWith(60);
  });
});
