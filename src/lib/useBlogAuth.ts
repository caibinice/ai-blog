import { computed, reactive } from 'vue'

export interface BlogAuthUser {
  id: number
  email: string
  displayName: string
}

type AuthModalMode = 'login' | 'register'

const state = reactive({
  user: null as BlogAuthUser | null,
  ready: false,
  modalOpen: false,
  modalMode: 'login' as AuthModalMode,
  submitting: false,
  error: '',
})

let inflightLoad: Promise<void> | null = null

async function fetchSession(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    const response = await fetch('/api/blog/auth/me', {
      credentials: 'same-origin',
    })
    if (response.ok) {
      const body = await response.json() as { authenticated?: boolean; user?: BlogAuthUser | null }
      state.user = body.authenticated && body.user ? body.user : null
    } else {
      state.user = null
    }
  } catch {
    state.user = null
  } finally {
    state.ready = true
  }
}

export function ensureAuthLoaded(force = false): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (!force && state.ready) return Promise.resolve()
  if (!force && inflightLoad) return inflightLoad
  inflightLoad = fetchSession().finally(() => {
    inflightLoad = null
  })
  return inflightLoad
}

export function openAuthModal(mode: AuthModalMode = 'login') {
  state.modalMode = mode
  state.error = ''
  state.modalOpen = true
}

export function closeAuthModal() {
  state.modalOpen = false
  state.error = ''
}

async function submitAuth(
  endpoint: '/api/blog/auth/login' | '/api/blog/auth/register',
  payload: Record<string, string>,
  fallbackError: string,
): Promise<boolean> {
  state.submitting = true
  state.error = ''
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    })
    const body = await response.json().catch(() => ({})) as {
      authenticated?: boolean
      user?: BlogAuthUser | null
      detail?: string | Array<{ msg?: string }>
    }
    if (!response.ok) {
      const detailText = Array.isArray(body.detail)
        ? body.detail.map((item) => item.msg).filter(Boolean).join(' ')
        : body.detail
      throw new Error(detailText || fallbackError)
    }
    state.user = body.authenticated && body.user ? body.user : null
    state.ready = true
    state.modalOpen = false
    return true
  } catch (cause) {
    state.error = cause instanceof Error ? cause.message : fallbackError
    return false
  } finally {
    state.submitting = false
  }
}

export async function login(email: string, password: string, fallbackError: string): Promise<boolean> {
  return submitAuth('/api/blog/auth/login', { email, password }, fallbackError)
}

export async function register(
  email: string,
  displayName: string,
  password: string,
  website: string,
  fallbackError: string,
): Promise<boolean> {
  return submitAuth(
    '/api/blog/auth/register',
    { email, displayName, password, website },
    fallbackError,
  )
}

export async function logout(): Promise<void> {
  if (typeof window === 'undefined') return
  try {
    await fetch('/api/blog/auth/logout', {
      method: 'POST',
      credentials: 'same-origin',
    })
  } finally {
    state.user = null
    state.ready = true
  }
}

export function useBlogAuth() {
  return {
    user: computed(() => state.user),
    authenticated: computed(() => Boolean(state.user)),
    ready: computed(() => state.ready),
    modalOpen: computed(() => state.modalOpen),
    modalMode: computed(() => state.modalMode),
    submitting: computed(() => state.submitting),
    error: computed(() => state.error),
    openAuthModal,
    closeAuthModal,
    setModalMode: (mode: AuthModalMode) => {
      state.modalMode = mode
      state.error = ''
    },
    ensureAuthLoaded,
    login,
    register,
    logout,
  }
}
