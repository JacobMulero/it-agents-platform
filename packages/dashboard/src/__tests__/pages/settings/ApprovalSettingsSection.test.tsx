import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ApprovalSettingsSection } from '../../../pages/settings/ApprovalSettingsSection.js';

afterEach(cleanup);

describe('ApprovalSettingsSection', () => {
  it('should render 4 policy options with current selected', () => {
    render(
      <ApprovalSettingsSection
        policy={{ mode: 'always-ask', allowlist: [] }}
        onSave={() => {}}
      />,
    );

    expect(screen.getByLabelText(/always-ask/i)).toBeDefined();
    expect(screen.getByLabelText(/allowlist/i)).toBeDefined();
    expect(screen.getByLabelText(/critical-only/i)).toBeDefined();
    expect(screen.getByLabelText(/autonomous/i)).toBeDefined();
  });

  it('should show allowlist editor when allowlist is selected', () => {
    render(
      <ApprovalSettingsSection
        policy={{ mode: 'allowlist', allowlist: ['restart_service'] }}
        onSave={() => {}}
      />,
    );

    expect(screen.getByText('restart_service')).toBeDefined();
  });

  it('should call onSave when save button is clicked', () => {
    const onSave = vi.fn();
    render(
      <ApprovalSettingsSection
        policy={{ mode: 'always-ask', allowlist: [] }}
        onSave={onSave}
      />,
    );

    fireEvent.click(screen.getByLabelText(/critical-only/i));
    fireEvent.click(screen.getByText(/save changes/i));

    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ mode: 'critical-only' }));
  });
});
