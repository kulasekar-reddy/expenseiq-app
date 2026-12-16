import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { App } from './App'

test('shows the app inside its layout', () => {
  render(<MemoryRouter><App /></MemoryRouter>)
  expect(screen.getByRole('main')).toBeInTheDocument()
})
