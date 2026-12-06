import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authApi } from '../api/auth.js'
import { SESSION_EXPIRED_EVENT } from '../api/client.js'

const AuthContext = createContext(null)

// state: 'loading' while we ask the backend who is signed in; then 'ready' or 'offline'.
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [setupRequired, setSetupRequired] = useState(false)
  const [state, setState] = useState('loading')

  const refresh = useCallback(async () => {
    setState('loading')
    try {
      const { setupRequired: needsSetup } = await authApi.status()
      setSetupRequired(needsSetup)
      if (needsSetup) setUser(null)
      else setUser(await authApi.me().catch(() => null))
      setState('ready')
    } catch {
      setUser(null)
      setState('offline')
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  useEffect(() => {
    const onExpired = () => setUser(null)
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
  }, [])

  const value = {
    user,
    state,
    setupRequired,
    refresh,
    login: async (data) => setUser(await authApi.login(data)),
    setup: async (data) => {
      const u = await authApi.setup(data)
      setSetupRequired(false)
      setUser(u)
    },
    logout: async () => {
      await authApi.logout().catch(() => {})
      setUser(null)
    },
    updateProfile: async (data) => setUser(await authApi.updateProfile(data)),
    changePassword: (data) => authApi.changePassword(data),
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
