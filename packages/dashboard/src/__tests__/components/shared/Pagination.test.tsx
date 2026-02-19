import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Pagination } from '../../../components/shared/Pagination.js';

afterEach(cleanup);

describe('Pagination', () => {
  it('should show current page and total pages', () => {
    render(<Pagination currentPage={1} totalPages={5} onPageChange={() => {}} />);
    expect(screen.getByText(/1.*5/)).toBeDefined();
  });

  it('should disable previous button on first page', () => {
    render(<Pagination currentPage={1} totalPages={5} onPageChange={() => {}} />);
    const prevBtn = screen.getByRole('button', { name: /previous/i });
    expect(prevBtn.getAttribute('disabled')).not.toBeNull();
  });

  it('should call onPageChange with next page on click', () => {
    const onPageChange = vi.fn();
    render(<Pagination currentPage={1} totalPages={5} onPageChange={onPageChange} />);
    fireEvent.click(screen.getByRole('button', { name: /next/i }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('should disable next button on last page', () => {
    render(<Pagination currentPage={5} totalPages={5} onPageChange={() => {}} />);
    const nextBtn = screen.getByRole('button', { name: /next/i });
    expect(nextBtn.getAttribute('disabled')).not.toBeNull();
  });
});
