function Topbar() {
  return (
    <header className="flex h-20 items-center justify-between border-b border-slate-200 bg-white px-8">
      {/* Page heading */}
      <div>
        <h2 className="text-xl font-bold text-slate-800">
          Dashboard
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Welcome back! Here's your placement overview.
        </p>
      </div>

      {/* Search and profile */}
      <div className="flex items-center gap-6">
        <div className="hidden md:block">
          <input
            type="search"
            placeholder="Search..."
            className="w-64 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <button
          type="button"
          aria-label="Notifications"
          className="relative rounded-full p-2 text-xl text-slate-600 hover:bg-slate-100"
        >
          🔔
          <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-red-500" />
        </button>

        <div className="flex items-center gap-3 border-l border-slate-200 pl-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 font-semibold text-blue-700">
            S
          </div>

          <div className="hidden sm:block">
            <p className="text-sm font-semibold text-slate-800">
              Student
            </p>
            <p className="text-xs text-slate-500">
              Student
            </p>
          </div>
        </div>
      </div>
    </header>
  )
}

export default Topbar