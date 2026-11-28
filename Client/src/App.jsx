
import { useEffect, useState } from 'react'
import StudentLayout from './app/StudentLayout'
import StudentLogin from './features/auth/StudentLogin'
import api, { auth } from './services/api'

function App() {
  const [session, setSession] = useState(null)
  const [checkingSession, setCheckingSession] = useState(true)

  useEffect(() => {
    let active = true

    const verifySession = async () => {
      if (!auth.getToken()) {
        if (active) setCheckingSession(false)
        return
      }

      try {
        const response = await api.auth.me()
        if (active) setSession(response?.data || null)
      } catch {
        auth.clearToken()
      } finally {
        if (active) setCheckingSession(false)
      }
    }

    verifySession()

    return () => {
      active = false
    }
  }, [])

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-600">
        Checking your session...
      </div>
    )
  }

  return session
    ? <StudentLayout user={session} onLogout={() => { auth.clearToken(); setSession(null) }} />
    : <StudentLogin onLogin={setSession} />
}

export default App
