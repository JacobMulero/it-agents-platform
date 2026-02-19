import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { InviteUserDialog } from '../../../pages/settings/components/InviteUserDialog.js';

afterEach(cleanup);

describe('InviteUserDialog', () => {
  it('should render email input and role selector', () => {
    render(<InviteUserDialog open={true} onClose={() => {}} onSubmit={() => {}} />);

    expect(screen.getByLabelText(/email/i)).toBeDefined();
    expect(screen.getByLabelText(/role/i)).toBeDefined();
    expect(screen.getByText(/send invite/i)).toBeDefined();
  });

  it('should call onSubmit with email and role', () => {
    const onSubmit = vi.fn();
    render(<InviteUserDialog open={true} onClose={() => {}} onSubmit={onSubmit} />);

    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'new@co.com' } });
    fireEvent.change(screen.getByLabelText(/role/i), { target: { value: 'operator' } });
    fireEvent.click(screen.getByText(/send invite/i));

    expect(onSubmit).toHaveBeenCalledWith('new@co.com', 'operator');
  });

  it('should not render when open is false', () => {
    render(<InviteUserDialog open={false} onClose={() => {}} onSubmit={() => {}} />);

    expect(screen.queryByLabelText(/email/i)).toBeNull();
  });

  it('should show error message when provided', () => {
    render(<InviteUserDialog open={true} onClose={() => {}} onSubmit={() => {}} error="User not found in Azure Entra ID" />);

    expect(screen.getByText(/not found in Azure Entra ID/i)).toBeDefined();
  });
});
