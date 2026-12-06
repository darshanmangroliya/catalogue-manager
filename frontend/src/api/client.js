import axios from 'axios'

// All requests go to /api on the same origin (Vite proxies it in development; Express serves both in `npm start`).
// The login token lives in an httpOnly cookie, so nothing is stored in localStorage.
const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 20000,
  headers: { 'Content-Type': 'application/json' },
})

// When any request says the session is gone, AuthContext listens and sends the user to the login page.
export const SESSION_EXPIRED_EVENT = 'cm:session-expired'

api.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status
    const url = err.config?.url || ''
    if (status === 401 && !url.startsWith('/auth/login') && !url.startsWith('/auth/setup') && !url.startsWith('/auth/me')) {
      window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT))
    }
    return Promise.reject(err)
  },
)

// Friendly message + per-field errors from the API's { error: { message, fields } } shape.
export function apiError(err) {
  if (err.response?.data?.error) return err.response.data.error
  if (err.code === 'ECONNABORTED') return { message: 'The server took too long to answer. Try again.' }
  if (!err.response || err.response.status === 502 || err.response.status === 504)
    return { message: 'Cannot reach the backend. Is it running? (npm run dev in the project folder)' }
  return { message: err.message || 'Something went wrong.' }
}

export default api
