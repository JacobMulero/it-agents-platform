import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EmptyState } from '../../../components/shared/EmptyState.js';

describe('EmptyState', () => {
  it('should render title and subtitle', () => {
    render(<EmptyState title="No agents" subtitle="Register your first agent" />);
    expect(screen.getByText('No agents')).toBeDefined();
    expect(screen.getByText('Register your first agent')).toBeDefined();
  });

  it('should render action button when provided', () => {
    const onAction = vi.fn();
    render(<EmptyState title="Empty" subtitle="Nothing here" actionLabel="Add" onAction={onAction} />);
    fireEvent.click(screen.getByText('Add'));
    expect(onAction).toHaveBeenCalled();
  });
});
