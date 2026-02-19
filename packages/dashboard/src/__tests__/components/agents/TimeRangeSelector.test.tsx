import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { TimeRangeSelector } from '../../../components/agents/TimeRangeSelector.js';

afterEach(cleanup);

describe('TimeRangeSelector', () => {
  it('should render all range options with active marked', () => {
    render(<TimeRangeSelector value="24h" onChange={() => {}} />);
    expect(screen.getByText('1h')).toBeDefined();
    expect(screen.getByText('6h')).toBeDefined();
    expect(screen.getByText('24h')).toBeDefined();
    expect(screen.getByText('3d')).toBeDefined();
    expect(screen.getByText('7d')).toBeDefined();

    const active = screen.getByText('24h');
    expect(active.getAttribute('aria-pressed')).toBe('true');
  });

  it('should call onChange with selected range on click', () => {
    const onChange = vi.fn();
    render(<TimeRangeSelector value="24h" onChange={onChange} />);
    fireEvent.click(screen.getByText('1h'));
    expect(onChange).toHaveBeenCalledWith('1h');
  });
});
