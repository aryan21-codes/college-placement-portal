const placementStats = [
  {
    title: 'Available Jobs',
    value: '24',
    description: 'Opportunities available',
    icon: '💼',
    color: 'bg-blue-50 text-blue-700',
  },
  {
    title: 'Applications',
    value: '08',
    description: 'Jobs applied to',
    icon: '📄',
    color: 'bg-purple-50 text-purple-700',
  },
  {
    title: 'Interviews',
    value: '03',
    description: 'Interviews scheduled',
    icon: '🎤',
    color: 'bg-orange-50 text-orange-700',
  },
  {
    title: 'Offers Received',
    value: '01',
    description: 'Placement offers',
    icon: '🏆',
    color: 'bg-green-50 text-green-700',
  },
]

const upcomingActivities = [
  {
    title: 'Technical Assessment',
    company: 'ABC Technologies',
    date: '12 November 2026',
    type: 'Assessment',
  },
  {
    title: 'Pre-Placement Talk',
    company: 'XYZ Solutions',
    date: '15 November 2026',
    type: 'Placement Talk',
  },
  {
    title: 'Technical Interview',
    company: 'Tech Innovations',
    date: '18 November 2026',
    type: 'Interview',
  },
]

const recentApplications = [
  {
    company: 'ABC Technologies',
    role: 'Software Developer',
    date: '05 Nov 2026',
    status: 'Under Review',
  },
  {
    company: 'XYZ Solutions',
    role: 'Data Analyst',
    date: '03 Nov 2026',
    status: 'Shortlisted',
  },
  {
    company: 'Tech Innovations',
    role: 'Frontend Developer',
    date: '01 Nov 2026',
    status: 'Applied',
  },
]

function StudentDashboard() {
  return (
    <div className="space-y-8">
      {/* Welcome section */}
      <section>
        <h1 className="text-2xl font-bold text-slate-800">
          Welcome back, Student! 👋
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Track your placement journey and explore new career opportunities.
        </p>
      </section>

      {/* Placement statistics */}
      <section>
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-800">
            Placement Overview
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Your placement activities at a glance.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
          {placementStats.map((stat) => (
            <div
              key={stat.title}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-500">
                  {stat.title}
                </p>
                <span
                  className={`flex h-11 w-11 items-center justify-center rounded-lg text-xl ${stat.color}`}
                >
                  {stat.icon}
                </span>
              </div>

              <h3 className="mt-4 text-3xl font-bold text-slate-800">
                {stat.value}
              </h3>

              <p className="mt-1 text-xs text-slate-500">
                {stat.description}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Profile completion and opportunities */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-800">
                Profile Completion
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                Complete your profile to improve your placement opportunities.
              </p>
            </div>

            <span className="text-2xl font-bold text-blue-700">75%</span>
          </div>

          <div className="mt-5 h-3 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="h-full w-3/4 rounded-full bg-blue-600" />
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-500">
              Complete the remaining profile sections.
            </p>

            <button
              type="button"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
            >
              Complete Profile
            </button>
          </div>
        </div>

        <div className="rounded-xl bg-blue-700 p-6 text-white shadow-sm">
          <p className="text-sm font-medium text-blue-100">
            Career Opportunities
          </p>

          <h2 className="mt-3 text-2xl font-bold">
            Find your next opportunity!
          </h2>

          <p className="mt-3 text-sm leading-6 text-blue-100">
            Explore available jobs and internships that match your skills and
            career interests.
          </p>

          <button
            type="button"
            className="mt-6 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-50"
          >
            Explore Jobs →
          </button>
        </div>
      </section>

      {/* Recent applications */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-slate-800">
            Recent Applications
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Keep track of your recently applied jobs.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="px-4 py-3 font-medium">Company</th>
                <th className="px-4 py-3 font-medium">Position</th>
                <th className="px-4 py-3 font-medium">Applied Date</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>

            <tbody>
              {recentApplications.map((application) => (
                <tr
                  key={application.company}
                  className="border-b border-slate-100 last:border-0"
                >
                  <td className="px-4 py-4 font-medium text-slate-800">
                    {application.company}
                  </td>

                  <td className="px-4 py-4 text-slate-600">
                    {application.role}
                  </td>

                  <td className="px-4 py-4 text-slate-600">
                    {application.date}
                  </td>

                  <td className="px-4 py-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        application.status === 'Shortlisted'
                          ? 'bg-green-50 text-green-700'
                          : application.status === 'Under Review'
                            ? 'bg-orange-50 text-orange-700'
                            : 'bg-blue-50 text-blue-700'
                      }`}
                    >
                      {application.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Upcoming activities */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-5">
          <h2 className="text-lg font-semibold text-slate-800">
            Upcoming Activities
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Stay updated with your upcoming placement events.
          </p>
        </div>

        <div className="space-y-4">
          {upcomingActivities.map((activity) => (
            <div
              key={activity.title}
              className="flex flex-col justify-between gap-3 rounded-lg border border-slate-100 p-4 sm:flex-row sm:items-center"
            >
              <div>
                <h3 className="font-semibold text-slate-800">
                  {activity.title}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {activity.company}
                </p>
              </div>

              <div className="sm:text-right">
                <p className="text-sm font-medium text-blue-700">
                  {activity.date}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {activity.type}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

export default StudentDashboard