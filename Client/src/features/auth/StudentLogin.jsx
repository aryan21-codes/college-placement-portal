
import { useState } from 'react'
import StudentLayout from '../../app/StudentLayout'

function StudentLogin() {
  const [screen, setScreen] = useState('login')
  const [showPassword, setShowPassword] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [resetEmail, setResetEmail] = useState('')
  const [error, setError] = useState('')
  const [resetMessage, setResetMessage] = useState('')
  const [loggedIn, setLoggedIn] = useState(false)

  const emailPattern = /^[a-zA-Z0-9._%+-]+@cmrit\.ac\.in$/i

  const strongPassword =
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#])[A-Za-z\d@$!%*?&#]{8,}$/

  const handleLogin = (e) => {
    e.preventDefault()
    setError('')

    if (!emailPattern.test(email.trim())) {
      setError('Please enter a valid @cmrit.ac.in email address.')
      return
    }

    if (!strongPassword.test(password)) {
      setError(
        'Password must contain at least 8 characters, uppercase, lowercase, a number and a special character.'
      )
      return
    }

    // Frontend testing only. Real authentication will be connected later.
    setLoggedIn(true)
  }

  const handleForgotPassword = (e) => {
    e.preventDefault()
    setResetMessage('')

    if (!emailPattern.test(resetEmail.trim())) {
      setResetMessage('Please enter a valid @cmrit.ac.in email address.')
      return
    }

    // Actual reset email delivery requires backend integration.
    setResetMessage(
      'Email format accepted. Password reset will be available after account verification is connected.'
    )
  }

  if (loggedIn) {
    return <StudentLayout />
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-100 px-4 py-10">
      <div className="w-full max-w-5xl grid md:grid-cols-2 bg-white rounded-2xl shadow-xl overflow-hidden">

        {/* Left Section */}
        <div className="hidden md:flex flex-col justify-between bg-gradient-to-br from-blue-950 to-blue-700 text-white p-12">
          <div>
            <h2 className="text-2xl font-bold tracking-wide">CMRIT Superset</h2>
            <p className="text-blue-200 text-sm mt-1">
              Student Placement Portal
            </p>
          </div>

          <div>
            <p className="text-blue-200 text-sm font-medium mb-4">
              YOUR FUTURE STARTS HERE
            </p>

            <h1 className="text-4xl font-bold leading-tight">
              Discover Opportunities.
              <br />
              Build Your Future.
            </h1>

            <p className="text-blue-100 mt-5 leading-relaxed">
              Manage your student profile, explore career opportunities
              and stay connected with placement activities.
            </p>
          </div>

          <p className="text-blue-200 text-xs">
            CMR Institute of Technology
          </p>
        </div>

        {/* Right Section */}
        <div className="p-8 sm:p-12 flex flex-col justify-center">

          {screen === 'login' ? (
            <>
              <div className="mb-8">
                <p className="text-blue-700 font-semibold text-sm tracking-wider">
                  STUDENT LOGIN
                </p>

                <h1 className="text-3xl font-bold text-slate-800 mt-3">
                  Welcome Back
                </h1>

                <p className="text-slate-500 mt-2 text-sm">
                  Sign in to continue to your account.
                </p>
              </div>

              <form onSubmit={handleLogin} className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    College Email
                  </label>

                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="student@cmrit.ac.in"
                    autoComplete="username"
                    required
                    className="w-full px-4 py-3 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    Password
                  </label>

                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                      required
                      className="w-full px-4 py-3 pr-12 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-blue-700"
                    >
                      {showPassword ? (
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M3 3l18 18" />
                          <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                          <path d="M9.9 5.2A11 11 0 0 1 12 5c5 0 9 4 10 7-0.4 1.2-1.2 2.3-2.2 3.2" />
                          <path d="M6.6 6.6C4.4 7.8 2.6 9.8 2 12c1 3 5 7 10 7 1.1 0 2.2-.2 3.2-.6" />
                        </svg>
                      ) : (
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
                          <circle cx="12" cy="12" r="3" />
                        </svg>
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setResetEmail(email)
                      setResetMessage('')
                      setScreen('forgot')
                    }}
                    className="text-sm text-blue-700 font-medium hover:underline"
                  >
                    Forgot Password?
                  </button>
                </div>

                {error && (
                  <p className="text-sm text-red-600 bg-red-50 rounded-lg p-3">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full bg-blue-700 hover:bg-blue-800 text-white font-semibold py-3 rounded-lg transition duration-200"
                >
                  Sign In
                </button>
              </form>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setScreen('login')
                  setResetMessage('')
                }}
                className="text-sm text-blue-700 font-medium hover:underline self-start mb-8"
              >
                ← Back to Login
              </button>

              <div className="mb-8">
                <p className="text-blue-700 font-semibold text-sm tracking-wider">
                  ACCOUNT RECOVERY
                </p>

                <h1 className="text-3xl font-bold text-slate-800 mt-3">
                  Forgot Password?
                </h1>

                <p className="text-slate-500 mt-2 text-sm leading-relaxed">
                  Enter your registered college email address to begin
                  the password recovery process.
                </p>
              </div>

              <form onSubmit={handleForgotPassword} className="space-y-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">
                    College Email
                  </label>

                  <input
                    type="email"
                    value={resetEmail}
                    onChange={(e) => {
                      setResetEmail(e.target.value)
                      setResetMessage('')
                    }}
                    placeholder="student@cmrit.ac.in"
                    required
                    className="w-full px-4 py-3 border border-slate-300 rounded-lg outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition"
                  />
                </div>

                {resetMessage && (
                  <p className="text-sm text-blue-700 bg-blue-50 rounded-lg p-3">
                    {resetMessage}
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full bg-blue-700 hover:bg-blue-800 text-white font-semibold py-3 rounded-lg transition duration-200"
                >
                  Continue
                </button>
              </form>
            </>
          )}

          <p className="text-center text-xs text-slate-400 mt-10">
            © 2026 CMR Institute of Technology. All rights reserved.
          </p>
        </div>
      </div>
    </div>
  )
}

export default StudentLogin
