import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { ActionCard } from '../../../pages/diagnostics/components/ActionCard.js';

afterEach(cleanup);

const baseAction = {
  description: 'Kill runaway process',
  command: 'kill -9 1234',
  risk_level: 'medium' as const,
  expected_outcome: 'CPU drops to normal',
  order: 1,
};

describe('ActionCard', () => {
  it('should render action with risk badge and buttons', () => {
    render(
      <ActionCard
        action={baseAction}
        onAccept={vi.fn()}
        onModify={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );

    expect(screen.getByText('Kill runaway process')).toBeDefined();
    expect(screen.getByText('kill -9 1234')).toBeDefined();
    expect(screen.getByText(/medium/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /aceptar/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /modificar/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /descartar/i })).toBeDefined();
  });

  it('should call onAccept when accept is clicked', () => {
    const onAccept = vi.fn();
    render(
      <ActionCard
        action={baseAction}
        onAccept={onAccept}
        onModify={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /aceptar/i }));
    expect(onAccept).toHaveBeenCalledOnce();
  });

  it('should call onDismiss when dismiss is clicked', () => {
    const onDismiss = vi.fn();
    render(
      <ActionCard
        action={baseAction}
        onAccept={vi.fn()}
        onModify={vi.fn()}
        onDismiss={onDismiss}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /descartar/i }));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
