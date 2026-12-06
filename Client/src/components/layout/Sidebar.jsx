
const PLACEMENT_PORTAL_URL =
  import.meta.env.VITE_PLACEMENT_URL || '/placement/placement-statistics'

const navigationItems = [
  { name: 'Dashboard', icon: '⌂', page: 'dashboard' },
  { name: 'My Profile', icon: '👤', page: 'profile' },
  { name: 'Placement Statistics', icon: '📊', href: PLACEMENT_PORTAL_URL },
  { name: 'Jobs & Internships', icon: '💼' },
  { name: 'Assessments', icon: '📝' },
  { name: 'Interviews', icon: '🎤' },
  { name: 'Events', icon: '📅' },
  { name: 'Competitions', icon: '🏆' },
  { name: 'Launchpad', icon: '🚀' },
]

function Sidebar({ currentPage, onNavigate, user }) {
  const rawName = user?.student?.name?.trim() || user?.name?.trim() || ''
  const displayName = rawName || user?.email || 'User'
  const avatarInitial = rawName ? rawName.charAt(0).toUpperCase() : 'U'
  return (
    <aside className="flex min-h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white px-5 py-6">
      <div className="mb-10">
        <h1 className="text-2xl font-bold tracking-tight text-blue-700">
          Career<span className="text-slate-800">Connect</span>
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          College Placement Portal
        </p>
      </div>

      <nav className="flex-1 space-y-2">
        <p className="mb-4 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Main Menu
        </p>

        {navigationItems.map((item) =>
          item.href ? (
            <a
              key={item.name}
              href={item.href}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium text-slate-600 transition hover:bg-slate-100"
            >
              <span className="text-lg">{item.icon}</span>
              <span>{item.name}</span>
            </a>
          ) : (
            <button
              key={item.name}
              type="button"
              disabled={!item.page}
              onClick={() => item.page && onNavigate(item.page)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-sm font-medium transition ${
                currentPage === item.page
                  ? 'bg-blue-50 text-blue-700'
                  : 'text-slate-600 hover:bg-slate-100'
              } ${!item.page ? 'cursor-not-allowed opacity-70' : ''}`}
            >
              <span className="text-lg">{item.icon}</span>
              <span>{item.name}</span>
            </button>
          )
        )}
      </nav>

      <div className="border-t border-slate-200 pt-5">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700">
            {avatarInitial}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-800">{displayName}</p>
            <p className="text-xs text-slate-500">{user?.role || 'Account'}</p>
          </div>
        </div>
      </div>
    </aside>
  )
}

export default Sidebar
