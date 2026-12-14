// Login page: first-run owner account, sign in, wrong password, and pages that need a sign-in.
import { describe, expect, test } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { authApi } from '../../src/api/auth.js'
import { owner, renderApp, apiFailure } from './render.jsx'

const input = (placeholder) => screen.getByPlaceholderText(placeholder)

describe('Login', () => {
  test('a page that needs a sign-in sends you to the login page', async () => {
    await renderApp('/history', { signedIn: false })
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByText('Upload History')).not.toBeInTheDocument()
  })

  test('says what is missing before asking the backend', async () => {
    const user = userEvent.setup()
    await renderApp('/login', { signedIn: false })
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('Email is required')).toBeInTheDocument()
    expect(screen.getByText('Password is required')).toBeInTheDocument()

    await user.type(input('you@example.com'), 'not-an-email')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument()
    expect(authApi.login).not.toHaveBeenCalled()
  })

  test('signs in and opens the Dashboard', async () => {
    const user = userEvent.setup()
    authApi.login.mockResolvedValue(owner)
    await renderApp('/login', { signedIn: false })
    await user.type(input('you@example.com'), 'owner@example.com')
    await user.type(input('••••••••'), 'sup3r-secret')
    await user.click(screen.getByRole('checkbox', { name: /remember me/i }))
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(authApi.login).toHaveBeenCalledWith({ email: 'owner@example.com', password: 'sup3r-secret', remember: false })
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
    expect(screen.getByText('Welcome back!')).toBeInTheDocument()
  })

  test('a wrong password shows the message from the backend and stays on the page', async () => {
    const user = userEvent.setup()
    authApi.login.mockRejectedValue(apiFailure(401, { message: 'Email or password is wrong.' }))
    await renderApp('/login', { signedIn: false })
    await user.type(input('you@example.com'), 'owner@example.com')
    await user.type(input('••••••••'), 'wrong-password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByText('Email or password is wrong.')).toBeInTheDocument()
    expect(screen.getByText('Sign-in failed')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  test('first run: creates the owner account, checking name, length and matching passwords', async () => {
    const user = userEvent.setup()
    authApi.setup.mockResolvedValue(owner)
    await renderApp('/login', { signedIn: false, setupRequired: true })
    expect(screen.getByRole('heading', { name: 'Create your owner account' })).toBeInTheDocument()

    await user.type(input('you@example.com'), 'owner@example.com')
    const [password, confirm] = screen.getAllByPlaceholderText('••••••••')
    await user.type(password, 'short')
    await user.type(confirm, 'different')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByText('Your name is required')).toBeInTheDocument()
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument()
    expect(authApi.setup).not.toHaveBeenCalled()

    await user.type(input('Store owner'), 'Store Owner')
    await user.clear(password)
    await user.type(password, 'sup3r-secret')
    await user.clear(confirm)
    await user.type(confirm, 'sup3r-secret')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    expect(authApi.setup).toHaveBeenCalledWith({ name: 'Store Owner', email: 'owner@example.com', password: 'sup3r-secret' })
    expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeInTheDocument()
  })

  test('when the backend is not running it says so and Sign in is switched off', async () => {
    await renderApp('/login', { offline: true })
    expect(screen.getByText('Cannot reach the backend')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
  })
})
