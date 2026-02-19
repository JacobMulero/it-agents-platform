import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { AlertSettingsSection } from '../../../pages/settings/AlertSettingsSection.js';

afterEach(cleanup);

describe('AlertSettingsSection', () => {
  it('should render threshold inputs with current values', () => {
    render(
      <AlertSettingsSection
        thresholds={{ cpu_threshold: 90, memory_threshold: 85, disk_threshold: 80 }}
        onSave={() => {}}
      />,
    );

    expect((screen.getByLabelText(/cpu/i) as HTMLInputElement).value).toBe('90');
    expect((screen.getByLabelText(/memory/i) as HTMLInputElement).value).toBe('85');
    expect((screen.getByLabelText(/disk/i) as HTMLInputElement).value).toBe('80');
  });

  it('should call onSave with updated thresholds', () => {
    const onSave = vi.fn();
    render(
      <AlertSettingsSection
        thresholds={{ cpu_threshold: 90, memory_threshold: 85, disk_threshold: 80 }}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText(/cpu/i), { target: { value: '95' } });
    fireEvent.click(screen.getByText(/save changes/i));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ cpu_threshold: 95 }));
  });
});
