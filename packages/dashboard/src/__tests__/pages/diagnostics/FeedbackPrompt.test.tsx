import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { FeedbackPrompt } from '../../../pages/diagnostics/components/FeedbackPrompt.js';

afterEach(cleanup);

describe('FeedbackPrompt', () => {
  it('should render feedback buttons when action was executed successfully', () => {
    render(<FeedbackPrompt actionExecuted={true} onFeedback={vi.fn()} />);

    expect(screen.getByText(/resolvio el problema/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /^si$/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /^no$/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /omitir/i })).toBeDefined();
  });

  it('should NOT render when action was not executed', () => {
    const { container } = render(<FeedbackPrompt actionExecuted={false} onFeedback={vi.fn()} />);
    expect(container.textContent).toBe('');
  });

  it('should call onFeedback with true when Si is clicked', () => {
    const onFeedback = vi.fn();
    render(<FeedbackPrompt actionExecuted={true} onFeedback={onFeedback} />);
    fireEvent.click(screen.getByRole('button', { name: /^si$/i }));
    expect(onFeedback).toHaveBeenCalledWith(true);
  });

  it('should call onFeedback with null when Omitir is clicked', () => {
    const onFeedback = vi.fn();
    render(<FeedbackPrompt actionExecuted={true} onFeedback={onFeedback} />);
    fireEvent.click(screen.getByRole('button', { name: /omitir/i }));
    expect(onFeedback).toHaveBeenCalledWith(null);
  });
});
