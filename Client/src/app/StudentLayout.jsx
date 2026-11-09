import { useState } from 'react'
import Topbar from '../components/layout/Topbar'
import StudentDashboard from '../features/dashboard/student/StudentDashboard'
import StudentProfile from '../features/profile/pages/StudentProfile'

function StudentLayout() {
  const [currentPage, setCurrentPage] = useState('profile')

  return (
    <div className="min-h-screen bg-slate-50">
      {currentPage === 'dashboard' && (
        <>
          <Topbar />
          <main className="p-6 md:p-8">
            <StudentDashboard />
          </main>
        </>
      )}

      {currentPage === 'profile' && (
        <main className="min-h-screen bg-white">
          <StudentProfile />
        </main>
      )}
    </div>
  )
}

export default StudentLayout