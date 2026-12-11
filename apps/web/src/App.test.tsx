import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { ThemeProvider } from './context/ThemeContext'
import * as apiModule from './lib/api'
import { invalidateCatalog, useResource } from './hooks/useCatalog'

const guest = { session_type: 'guest', user: null, expires_at: '2099-01-01T00:00:00Z', planned_download_limit: 5, access_token: null }
const member = { ...guest, session_type: 'user', planned_download_limit: 10, user: { id: '1', full_name: 'Alex Reader', email: 'alex@example.com', role: 'reader' } }
const catalog = { items: [], total: 0, limit: 12, offset: 0 }
let handler: (url: string, options?: RequestInit) => Response
function json(value: unknown, status = 200) { return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } }) }
beforeEach(() => {
  invalidateCatalog()
  handler = url => url.endsWith('/auth/me') ? json({ detail: 'Sign in required.' }, 401) : url.endsWith('/categories') ? json([]) : json(catalog)
  vi.stubGlobal('fetch', vi.fn((url: string, options?: RequestInit) => Promise.resolve(handler(url, options))))
})
function open(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><ThemeProvider><AuthProvider><App /></AuthProvider></ThemeProvider></MemoryRouter>)
}

describe('Phase 1 interfaces', () => {
  it('renders landing and explains the programming catalog access types', async () => {
    open()
    expect(screen.getByRole('heading', { name: /your next chapter/i })).toBeInTheDocument()
    expect(await screen.findByText(/Free online editions and paid publisher listings are labeled separately/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /continue as guest/i })).toBeEnabled()
  })

  it('labels a paid book and links to its publisher without offering a free download', async () => {
    const book = { id: 'paid-rust', title: 'Rust for Rustaceans', author: 'Jon Gjengset', category: 'Rust', description: 'Advanced Rust programming techniques.', cover_url: null, source_url: 'https://nostarch.com/rust-rustaceans', license_type: 'Publisher listing; purchase required.', access_type: 'paid' }
    handler = url => url.endsWith('/auth/me') ? json(member) : url.endsWith('/books/paid-rust') ? json(book) : json(catalog)
    open('/app/books/paid-rust')
    expect(await screen.findByText('PAID PUBLISHER LISTING')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /View publisher listing/ })).toHaveAttribute('href', book.source_url)
    expect(screen.getByRole('button', { name: /Save to favorites/ })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /Record tracking demonstration/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /download/i })).not.toBeInTheDocument()
  })

  it('toggles a book between save and remove favorites', async () => {
    const book = { id: 'rust-book', title: 'The Rust Programming Language', author: 'Steve Klabnik', category: 'Rust', description: 'A book about Rust.', cover_url: null, source_url: 'https://doc.rust-lang.org/book/', license_type: 'Open source.', access_type: 'free_to_read' }
    let isFavorite = false
    handler = (url, options) => {
      if (url.endsWith('/auth/me')) return json(member)
      if (url.endsWith(`/books/${book.id}`)) return json(book)
      if (url.endsWith(`/favorites/${book.id}/status`)) return json({ is_favorite: isFavorite })
      if (url.endsWith('/favorites') && options?.method === 'POST') { isFavorite = true; return json({}) }
      if (url.endsWith(`/favorites/${book.id}`) && options?.method === 'DELETE') { isFavorite = false; return new Response(null, { status: 204 }) }
      return json(catalog)
    }
    const user = userEvent.setup()
    open(`/app/books/${book.id}`)
    const save = await screen.findByRole('button', { name: 'Save to favorites' })
    await user.click(save)
    const remove = await screen.findByRole('button', { name: 'Remove from favorites' })
    expect(remove).toHaveAttribute('aria-pressed', 'true')
    await user.click(remove)
    expect(await screen.findByRole('button', { name: 'Save to favorites' })).toHaveAttribute('aria-pressed', 'false')
    expect(vi.mocked(fetch).mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(true)
  })

  it('validates registration fields before calling registration API', async () => {
    const user = userEvent.setup()
    open('/register')
    await user.type(screen.getByLabelText('Full name'), 'A')
    await user.type(screen.getByLabelText('Email address'), 'invalid')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'short')
    await user.type(screen.getByLabelText('Confirm password'), 'different')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByText('Use at least 12 characters.')).toBeInTheDocument()
    expect(screen.getByText('Passwords do not match.')).toBeInTheDocument()
    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith('/auth/register'))).toBe(false)
  })

  it('shows a login error and then opens the dashboard after successful login', async () => {
    let attempts = 0
    const original = handler
    handler = url => url.endsWith('/auth/login') ? (++attempts === 1 ? json({ detail: 'Email or password is incorrect.' }, 401) : json(member)) : original(url)
    const user = userEvent.setup()
    open('/login')
    await user.type(screen.getByLabelText('Email address'), 'alex@example.com')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'a-long-test-passphrase')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: /hello, alex/i })).toBeInTheDocument()
  })

  it('creates a backend guest session, navigates modules, and ends the session', async () => {
    const original = handler
    handler = url => url.endsWith('/auth/guest') ? json(guest, 201) : url.endsWith('/auth/logout') ? new Response(null, { status: 204 }) : original(url)
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: /continue as guest/i }))
    expect(await screen.findByText('Guest reader')).toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: /my library/i })[0])
    expect(await screen.findByText('Download history')).toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: /ai assistant/i })[0])
    expect(await screen.findByText(/AI generation is not configured/i)).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Ask the library' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'End guest session' }))
    expect(await screen.findByRole('heading', { name: /your next chapter/i })).toBeInTheDocument()
  })

  it('opens guest Favorites without requesting private favorites or unrelated download history', async () => {
    handler = url => url.endsWith('/auth/me') ? json(guest) : json(catalog)
    open('/app/favorites')
    expect(await screen.findByRole('heading', { name: /Favorites\s*\./ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /^sign in$/i })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: /^create account$/i })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: /^continue exploring$/i })).toHaveAttribute('href', '/app/explore')
    expect(vi.mocked(fetch).mock.calls.some(([url]) => /\/(favorites|downloads)(\?|$)/.test(String(url)))).toBe(false)
  })

  it('keeps navigation selection and keyboard focus accessible with a decorative glass pill', async () => {
    handler = url => url.endsWith('/auth/me') ? json(guest) : url.endsWith('/categories') ? json([]) : json(catalog)
    const user = userEvent.setup()
    open('/app')
    await screen.findByText('Guest reader')
    const sidebarNav = screen.getByRole('navigation', { name: 'Main navigation' })
    const mobileNav = screen.getByRole('navigation', { name: 'Mobile navigation' })
    const sidebar = within(sidebarNav)
    const markers = [sidebarNav, mobileNav].map(nav => nav.querySelector('.nav-glass-pill'))
    const favorites = sidebar.getByRole('link', { name: 'Favorites' })
    favorites.focus()
    await user.keyboard('{Enter}')
    await screen.findByRole('heading', { name: /Favorites\s*\./ })
    expect(favorites).toHaveFocus()
    for (const [index, nav] of [sidebarNav, mobileNav].entries()) {
      const navigation = within(nav)
      const selected = navigation.getByRole('link', { name: 'Favorites' })
      expect(selected).toHaveAttribute('aria-current', 'page')
      const pills = nav.querySelectorAll<HTMLElement>('.nav-glass-pill')
      expect(pills).toHaveLength(1)
      expect(pills[0]).toBe(markers[index])
      expect(pills[0]).toHaveAttribute('aria-hidden', 'true')
      expect(pills[0].style.getPropertyValue('--nav-index')).toBe('3')
      expect(navigation.getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')
    }
    await user.tab()
    expect(sidebar.getByRole('link', { name: 'AI Assistant' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Collapse sidebar' }))
    expect(sidebar.getByRole('link', { name: 'Favorites' })).toHaveAttribute('aria-current', 'page')
  })

  it('reuses Explore results and categories when returning from another tab', async () => {
    handler = url => url.endsWith('/auth/me') ? json(guest) : url.endsWith('/categories') ? json([]) : json(catalog)
    const user = userEvent.setup()
    open('/app/explore')
    await screen.findByText('0 books to discover')
    const catalogRequests = () => vi.mocked(fetch).mock.calls.filter(([url]) => /\/(books\?|categories$)/.test(String(url)))
    expect(catalogRequests()).toHaveLength(2)
    const nav = within(screen.getByRole('navigation', { name: 'Main navigation' }))
    await user.click(nav.getByRole('link', { name: 'Favorites' }))
    await user.click(nav.getByRole('link', { name: 'Explore books' }))
    expect(screen.getByText('0 books to discover')).toBeInTheDocument()
    expect(catalogRequests()).toHaveLength(2)
  })

  it('expires public results and bypasses cached responses after retry and invalidation', async () => {
    const time = vi.spyOn(Date, 'now').mockReturnValue(10_000)
    try {
      let reads = 0
      handler = () => json({ total: ++reads })
      const load = () => renderHook(() => useResource<{ total: number }>('/books?limit=1'))
      const first = load()
      await waitFor(() => expect(first.result.current.data?.total).toBe(1))
      first.unmount()
      const cached = load()
      expect(cached.result.current.data?.total).toBe(1)
      act(() => cached.result.current.retry())
      await waitFor(() => expect(cached.result.current.data?.total).toBe(2))
      cached.unmount()
      time.mockReturnValue(40_001)
      const expired = load()
      await waitFor(() => expect(expired.result.current.data?.total).toBe(3))
      expired.unmount()
      invalidateCatalog()
      const invalidated = load()
      await waitFor(() => expect(invalidated.result.current.data?.total).toBe(4))
    } finally {
      time.mockRestore()
    }
  })

  it.each([401, 403])('keeps guest navigation available after a feature responds with %i', async status => {
    handler = url => {
      if (url.endsWith('/auth/me')) return json(guest)
      if (url.includes('/downloads?')) return json({ detail: 'Tracking is unavailable for this request.' }, status)
      if (url.endsWith('/assistant/status')) return json({ generation_available: false, provider: 'openai', model: null })
      if (url.endsWith('/categories')) return json([])
      return json(catalog)
    }
    const user = userEvent.setup()
    open('/app/favorites')
    expect(await screen.findByRole('heading', { name: /Favorites\s*\./ })).toBeInTheDocument()
    await user.click(screen.getAllByRole('link', { name: 'My Library' })[0])
    expect(await screen.findByRole('alert')).toHaveTextContent('Tracking is unavailable for this request.')
    await user.click(screen.getAllByRole('link', { name: 'AI Assistant' })[0])
    expect(await screen.findByRole('textbox', { name: 'Ask the library' })).toBeEnabled()
    await user.click(screen.getAllByRole('link', { name: 'Explore books' })[0])
    expect(await screen.findByRole('searchbox', { name: 'Search books' })).toBeInTheDocument()
    expect(screen.getByText('Guest reader')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
    const profileRequests = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/auth/me'))
    expect(profileRequests.length).toBe(status === 401 ? 2 : 1)
  })

  it('offers in-page guest recovery after confirmed session expiry', async () => {
    let profileChecks = 0
    let recovered = false
    handler = url => {
      if (url.endsWith('/auth/me')) return ++profileChecks === 1 || recovered ? json(guest) : json({ detail: 'Session expired.' }, 401)
      if (url.includes('/downloads?')) return recovered ? json(catalog) : json({ detail: 'Session expired.' }, 401)
      if (url.endsWith('/auth/guest')) { recovered = true; return json(guest, 201) }
      return json(catalog)
    }
    open('/app/library')
    expect(await screen.findByRole('heading', { name: 'Your guest session ended.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue as Guest' })).toBeEnabled()
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
    expect(profileChecks).toBe(2)
    await userEvent.click(screen.getByRole('button', { name: 'Continue as Guest' }))
    expect(await screen.findByRole('heading', { name: /My Library\s*\./ })).toBeInTheDocument()
    expect(screen.getByText('Guest reader')).toBeInTheDocument()
  })

  it('preserves a registered session when only a feature request returns 401', async () => {
    handler = url => url.endsWith('/auth/me') ? json(member) : url.includes('/favorites?') ? json({ detail: 'Favorites temporarily unavailable.' }, 401) : json(catalog)
    open('/app/favorites')
    expect(await screen.findByRole('alert')).toHaveTextContent('Favorites temporarily unavailable.')
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/auth/me'))).toHaveLength(2))
    expect(screen.getByText('Alex', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Favorites\s*\./ })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
  })

  it('keeps the assistant interface open with sign-in actions when guest access is denied', async () => {
    handler = url => {
      if (url.endsWith('/auth/me')) return json(guest)
      if (url.endsWith('/assistant/status')) return json({ detail: 'An account is required for this assistant.' }, 403)
      return json(catalog)
    }
    open('/app/assistant')
    expect(await screen.findByRole('link', { name: /^sign in$/i })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: /^create account$/i })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('heading', { name: /Your library assistant/ })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Ask the library' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Send question' })).toBeDisabled()
    expect(screen.getByText('Guest reader')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/auth/me'))).toHaveLength(1)
  })

  it('keeps assistant chat permission denial in-page without an unusable retry action', async () => {
    handler = url => {
      if (url.endsWith('/auth/me')) return json(guest)
      if (url.endsWith('/assistant/status')) return json({ generation_available: false, provider: 'openai', model: null })
      if (url.endsWith('/assistant/chat')) return json({ detail: 'This session cannot ask assistant questions.' }, 403)
      return json(catalog)
    }
    open('/app/assistant')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Ask the library' }), 'Find Rust books')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('This session cannot ask assistant questions.')
    expect(screen.getByRole('link', { name: /^sign in$/i })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('textbox', { name: 'Ask the library' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Retry question' })).not.toBeInTheDocument()
    expect(screen.getByText('Guest reader')).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
  })

  it('does not discard a pending login after an older guest feature request returns 401', async () => {
    let finishLogin!: (response: Response) => void
    const original = handler
    vi.stubGlobal('fetch', vi.fn((url: string, options?: RequestInit) => {
      if (url.endsWith('/auth/me')) return Promise.resolve(json(guest))
      if (url.endsWith('/auth/login')) return new Promise<Response>(resolve => { finishLogin = resolve })
      if (url.endsWith('/downloads')) return Promise.resolve(json({ detail: 'Previous guest request expired.' }, 401))
      return Promise.resolve(original(url, options))
    }))
    const user = userEvent.setup()
    open('/app/favorites')
    await user.click(await screen.findByRole('link', { name: /^sign in$/i }))
    await user.type(screen.getByLabelText('Email address'), 'alex@example.com')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'a-long-test-passphrase')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    await waitFor(() => expect(finishLogin).toBeTypeOf('function'))
    await act(async () => {
      await expect(apiModule.api('/downloads')).rejects.toThrow('Previous guest request expired.')
    })
    await act(async () => { finishLogin(json(member)) })
    expect(await screen.findByText('Alex', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Favorites\s*\./ })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/auth/me'))).toHaveLength(1)
  })

  it('preserves identity when session validation has a network failure and permits feature retry', async () => {
    let profileChecks = 0
    let featureUnavailable = true
    handler = url => {
      if (url.endsWith('/auth/me')) {
        if (++profileChecks > 1) throw new TypeError('Network unavailable during session validation')
        return json(member)
      }
      if (url.includes('/favorites?') && featureUnavailable) return json({ detail: 'Favorites temporarily unavailable.' }, 401)
      return json(catalog)
    }
    vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => handler(url, options)))
    open('/app/favorites')
    expect(await screen.findByRole('alert')).toHaveTextContent('Favorites temporarily unavailable.')
    await waitFor(() => expect(profileChecks).toBe(2))
    expect(screen.getByText('Alex', { exact: true })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Favorites\s*\./ })).toBeInTheDocument()
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
    featureUnavailable = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { name: 'No favorites yet.' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Alex', { exact: true })).toBeInTheDocument()
  })

  it('requires sign-in with an expiry notice when the registered session is confirmed expired', async () => {
    let profileChecks = 0
    handler = url => {
      if (url.endsWith('/auth/me')) return ++profileChecks === 1 ? json(member) : json({ detail: 'Session expired.' }, 401)
      if (url.includes('/favorites?')) return json({ detail: 'Session expired.' }, 401)
      return json(catalog)
    }
    open('/app/favorites')
    expect(await screen.findByRole('form', { name: 'Login' })).toBeInTheDocument()
    expect(screen.getByText(/your session has expired/i)).toBeInTheDocument()
    expect(screen.queryByText('Alex', { exact: true })).not.toBeInTheDocument()
    expect(profileChecks).toBe(2)
  })

  it('restores a registered cookie session after the application remounts', async () => {
    handler = url => url.endsWith('/auth/me') ? json(member) : json(catalog)
    const first = open('/app/favorites')
    expect(await screen.findByRole('heading', { name: /Favorites\s*\./ })).toBeInTheDocument()
    first.unmount()
    open('/app/library')
    expect(await screen.findByRole('heading', { name: /My Library\s*\./ })).toBeInTheDocument()
    expect(screen.getByText('Alex', { exact: true })).toBeInTheDocument()
    const profileRequests = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith('/auth/me'))
    expect(profileRequests).toHaveLength(2)
    expect(profileRequests.every(([, options]) => options?.credentials === 'include')).toBe(true)
    expect(screen.queryByRole('form', { name: 'Login' })).not.toBeInTheDocument()
  })

  it('keeps administrator data protected from guests', async () => {
    handler = url => url.endsWith('/auth/me') ? json(guest) : json(catalog)
    open('/app/admin')
    expect(await screen.findByRole('heading', { name: 'Administrator access required.' })).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/admin/'))).toBe(false)
  })

  it('preserves the intended route through registration', async () => {
    const original = handler
    handler = url => url.endsWith('/auth/register') ? json(member, 201) : original(url)
    const user = userEvent.setup()
    open('/app/favorites')
    await user.click(await screen.findByRole('link', { name: 'Create an account' }))
    await user.type(screen.getByLabelText('Full name'), 'Alex Reader')
    await user.type(screen.getByLabelText('Email address'), 'alex@example.com')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'a-long-test-passphrase')
    await user.type(screen.getByLabelText('Confirm password'), 'a-long-test-passphrase')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('heading', { name: /Favorites\s*\./ })).toBeInTheDocument()
  })

  it('shows catalog network failures with a working retry', async () => {
    let failed = true
    const original = handler
    handler = url => {
      if (url.includes('/books') && failed) throw new TypeError('Network unavailable')
      return original(url)
    }
    // Fetch must return a rejected Promise as browsers do on network failure.
    vi.stubGlobal('fetch', vi.fn(async (url: string, options?: RequestInit) => handler(url, options)))
    open()
    expect(await screen.findByRole('alert')).toHaveTextContent('Cannot reach the library.')
    failed = false
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('ignores a stale initial profile response after login', async () => {
    let finishProfile!: (value: Response) => void
    const original = handler
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.endsWith('/auth/me')) return new Promise<Response>(resolve => { finishProfile = resolve })
      return Promise.resolve(url.endsWith('/auth/login') ? json(member) : original(url))
    }))
    const user = userEvent.setup()
    open('/login')
    await user.type(screen.getByLabelText('Email address'), 'alex@example.com')
    await user.type(screen.getByLabelText('Password', { exact: true }), 'a-long-test-passphrase')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('heading', { name: /hello, alex/i })).toBeInTheDocument()
    await act(async () => { finishProfile(json({ detail: 'Old session expired.' }, 401)) })
    expect(screen.getByRole('heading', { name: /hello, alex/i })).toBeInTheDocument()
  })

  it('waits for saved native credentials before checking the current profile', async () => {
    let finishRestore!: () => void
    const restore = vi.spyOn(apiModule, 'restoreBearer').mockImplementation(() => new Promise<void>(resolve => { finishRestore = resolve }))
    handler = url => url.endsWith('/auth/me') ? json(member) : url.endsWith('/categories') ? json([]) : json(catalog)
    open('/app')
    await waitFor(() => expect(restore).toHaveBeenCalledOnce())
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).endsWith('/auth/me'))).toBe(false)
    await act(async () => { finishRestore() })
    expect(await screen.findByRole('heading', { name: /hello, alex/i })).toBeInTheDocument()
  })

  it('returns home when logout discovers a revoked session', async () => {
    const original = handler
    handler = url => url.endsWith('/auth/me') ? json(guest) : url.endsWith('/auth/logout') ? json({ detail: 'Session expired.' }, 401) : original(url)
    open('/app')
    await userEvent.click(await screen.findByRole('button', { name: 'End guest session' }))
    expect(await screen.findByRole('heading', { name: /your next chapter/i })).toBeInTheDocument()
  })

  it('returns real linked catalog recommendations and sends follow-up conversation context', async () => {
    const book = { id: 'rust-id', title: 'The Rust Programming Language', author: 'Rust Project', category: 'Rust', description: 'Learn Rust.', cover_url: null, source_url: 'https://doc.rust-lang.org/book/', license_type: 'Authorized online edition', access_type: 'free_to_read' }
    const messages: { message: string; conversation_id: string | null }[] = []
    handler = (url, options) => {
      if (url.endsWith('/auth/me')) return json(member)
      if (url.endsWith('/assistant/status')) return json({ generation_available: false, provider: 'openai', model: null })
      if (url.endsWith('/assistant/chat')) {
        messages.push(JSON.parse(String(options?.body)))
        return json({ conversation_id: 'conversation-1', answer: 'One matching active catalog record.', books: [book], mode: 'catalog_only', generation_available: false, model: null })
      }
      return json(catalog)
    }
    open('/app/assistant')
    const input = await screen.findByRole('textbox', { name: 'Ask the library' })
    await userEvent.type(input, 'Find beginner Rust books')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    expect(await screen.findByRole('link', { name: /The Rust Programming Language/ })).toHaveAttribute('href', '/app/books/rust-id')
    await userEvent.type(input, 'Which are free?')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    await waitFor(() => expect(messages).toHaveLength(2))
    expect(messages[1].conversation_id).toBe('conversation-1')
  })

  it('denies the administrator screen to a normal registered account without requesting admin data', async () => {
    handler = url => url.endsWith('/auth/me') ? json(member) : json(catalog)
    open('/app/admin')
    expect(await screen.findByRole('heading', { name: 'Administrator access required.' })).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('/admin/'))).toBe(false)
  })

  it('distinguishes a configured provider failure from a missing AI key', async () => {
    handler = url => {
      if (url.endsWith('/auth/me')) return json(member)
      if (url.endsWith('/assistant/status')) return json({ generation_available: true, provider: 'openai', model: 'gpt-5-mini' })
      if (url.endsWith('/assistant/chat')) return json({ conversation_id: 'retry-conversation', answer: 'AI generation is unavailable right now. No matching books.', books: [], mode: 'provider_error', generation_available: false, model: 'gpt-5-mini' })
      return json(catalog)
    }
    open('/app/assistant')
    await userEvent.type(await screen.findByRole('textbox', { name: 'Ask the library' }), 'Rust books')
    await userEvent.click(screen.getByRole('button', { name: 'Send question' }))
    expect(await screen.findByText('Catalog retrieval · AI generation temporarily unavailable')).toBeInTheDocument()
    expect(screen.getByText('AI configured')).toBeInTheDocument()
    expect(screen.queryByText('Catalog retrieval is available. AI generation is not configured.')).not.toBeInTheDocument()
  })

  it('opens a free online edition in-app without consuming a download slot', async () => {
    const freeBook = {
      id: 'free-rust', title: 'The Rust Programming Language', author: 'Rust Project', category: 'Rust',
      description: 'Official introduction to Rust ownership, lifetimes, and systems programming.', cover_url: null,
      source_url: 'https://doc.rust-lang.org/book/', license_type: 'Open online edition', access_type: 'free_to_read',
      download_filename: null,
    }
    let downloads: { id: string; book: typeof freeBook; downloaded_at: string }[] = []
    handler = (url, options) => {
      if (url.endsWith('/auth/me')) return json(guest)
      if (url.endsWith('/books/free-rust')) return json(freeBook)
      if (url.endsWith('/downloads') && options?.method === 'POST') {
        downloads = [{ id: 'dl-1', book: freeBook, downloaded_at: '2026-12-04T00:00:00Z' }]
        return json({ id: 'dl-1', book: freeBook, downloaded_at: '2026-12-04T00:00:00Z', already_downloaded: false, allowance: { limit: 5, used: 1, remaining: 4 } }, 201)
      }
      if (url.includes('/downloads?')) return json({ items: downloads, total: downloads.length, limit: 12, offset: 0, allowance: { limit: 5, used: downloads.length, remaining: 5 - downloads.length } })
      return json(catalog)
    }
    const user = userEvent.setup()
    open('/app/books/free-rust')
    await user.click(await screen.findByRole('button', { name: 'Read online in app' }))
    expect(await screen.findByText('AUTHORIZED ONLINE EDITION')).toBeInTheDocument()
    expect(screen.getByTitle('The Rust Programming Language online reader')).toHaveAttribute('src', freeBook.source_url)
    expect(screen.getByText('Official introduction to Rust ownership, lifetimes, and systems programming.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open full online edition/ })).toHaveAttribute('href', freeBook.source_url)
    expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/downloads'), expect.objectContaining({ method: 'POST' }))
  })
})
