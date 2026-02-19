import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SummaryCard } from '../../../components/home/SummaryCard.js';

afterEach(cleanup);

describe('SummaryCard', () => {
  it('should render value, title and subtitle', () => {
    render(<SummaryCard title="Total Agents" value={47} subtitle="registered" />);
    expect(screen.getByText('47')).toBeDefined();
    expect(screen.getByText('Total Agents')).toBeDefined();
    expect(screen.getByText('registered')).toBeDefined();
  });

  it('should call onClick when clicked', () => {
    const onClick = vi.fn();
    render(<SummaryCard title="Online" value={42} onClick={onClick} />);
    fireEvent.click(screen.getByText('42'));
    expect(onClick).toHaveBeenCalled();
  });
});
