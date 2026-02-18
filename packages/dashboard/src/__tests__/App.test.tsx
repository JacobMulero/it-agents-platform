import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from '../App.js';

describe('App', () => {
  it('should render the app with title text', () => {
    render(<App />);
    expect(screen.getByText('IT Agents Dashboard')).toBeDefined();
  });
});
