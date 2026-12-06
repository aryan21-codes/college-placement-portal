import { useState } from 'react'
import Topbar from '../components/layout/Topbar'
import StudentDashboard from '../features/dashboard/student/StudentDashboard'
import StudentProfile from '../features/profile/pages/StudentProfile'

function StudentLayout({ user, onLogout }) {
  const [currentPage] = useState('profile')
  const isStudent = !user?.role || user.role === 'STUDENT'

  if (!isStudent) {
    return (
      <div className="min-h-screen bg-slate-50">
        <Topbar user={user} onLogout={onLogout} />
        <main className="p-6 md:p-8">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-semibold text-slate-800">
              {user.role === 'FPC' ? 'Faculty Placement Coordinator Portal' : 'Admin Portal'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Signed in as {user.email}.
            </p>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {currentPage === 'dashboard' && (
        <>
          <Topbar user={user} onLogout={onLogout} />
          <main className="p-6 md:p-8">
            <StudentDashboard />
          </main>
        </>
      )}

      {currentPage === 'profile' && (
        <main className="min-h-screen bg-white">
          <StudentProfile user={user} onLogout={onLogout} />
        </main>
      )}
    </div>
  )
}

export default StudentLayout