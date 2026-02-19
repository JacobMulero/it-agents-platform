import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { TerminalViewer } from '../../../components/shared/TerminalViewer.js';

afterEach(cleanup);

describe('TerminalViewer', () => {
  it('should render text with monospace font and dark background', () => {
    const { container } = render(<TerminalViewer content="Hello World" />);
    const pre = container.querySelector('pre');
    expect(pre).toBeDefined();
    expect(pre!.textContent).toBe('Hello World');
    expect(pre!.style.fontFamily).toContain('monospace');
    expect(pre!.style.backgroundColor).toBe('rgb(17, 24, 39)');
  });

  it('should show placeholder when content is empty', () => {
    render(<TerminalViewer content="" />);
    expect(screen.getByText(/waiting/i)).toBeDefined();
  });
});
