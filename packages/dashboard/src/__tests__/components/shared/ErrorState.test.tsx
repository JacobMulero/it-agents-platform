import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ErrorState } from '../../../components/shared/ErrorState.js';

describe('ErrorState', () => {
  it('should render error message and retry button', () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Failed to load" onRetry={onRetry} />);
    expect(screen.getByText('Failed to load')).toBeDefined();
    fireEvent.click(screen.getByText(/retry/i));
    expect(onRetry).toHaveBeenCalled();
  });
});
