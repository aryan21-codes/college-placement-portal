import { useEffect, useMemo, useState } from 'react'
import studentApi, { auth } from '../../services/studentApi'

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:5001/api' : '/api')
).replace(/\/+$/, '')

function formatDate(dateValue) {
  if (!dateValue) return 'No deadline specified'
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return 'No deadline specified'
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function StudentJobProfiles() {
  const [drives, setDrives] = useState([])
  const [selectedDriveId, setSelectedDriveId] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [applyingId, setApplyingId] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    Promise.resolve()
      .then(() => {
        if (cancelled) return null
        setLoading(true)
        setError('')
        return studentApi.applications.listDrives()
      })
      .then((res) => {
        if (cancelled || !res) return
        const items = Array.isArray(res?.data) ? res.data : []
        setDrives(items)
        if (items.length > 0) {
          setSelectedDriveId((prev) => prev || items[0].id)
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message || 'Unable to load available job posts.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [])

  const filteredDrives = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return drives
    return drives.filter(
      (d) =>
        d.title?.toLowerCase().includes(q) ||
        d.company?.name?.toLowerCase().includes(q) ||
        d.location?.toLowerCase().includes(q)
    )
  }, [drives, search])

  const selectedDrive = useMemo(
    () =>
      filteredDrives.find((d) => d.id === selectedDriveId) ||
      filteredDrives[0] ||
      null,
    [filteredDrives, selectedDriveId]
  )

  async function handleApply(drive) {
    if (!drive || drive.hasApplied || applyingId) return
    setApplyingId(drive.id)
    setError('')
    setMessage('')
    try {
      const res = await studentApi.applications.apply(drive.id)
      const status = res?.data?.status || 'APPLIED'
      setDrives((prev) =>
        prev.map((d) =>
          d.id === drive.id
            ? { ...d, hasApplied: true, applicationStatus: status }
            : d
        )
      )
      setMessage(`Successfully applied to ${drive.company?.name || 'company'} — ${drive.title}.`)
    } catch (err) {
      if (err.status === 409) {
        setDrives((prev) =>
          prev.map((d) =>
            d.id === drive.id
              ? { ...d, hasApplied: true, applicationStatus: d.applicationStatus || 'APPLIED' }
              : d
          )
        )
        setMessage(`You have already applied to ${drive.title}.`)
      } else {
        setError(err.message || 'Unable to submit application.')
      }
    } finally {
      setApplyingId('')
    }
  }

  async function handleDownloadAttachment(attachment) {
    try {
      const token = auth.getToken()
      const res = await fetch(
        `${API_BASE_URL}/placements/attachments/${encodeURIComponent(attachment.id)}/download`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }
      )
      if (!res.ok) throw new Error('Unable to download attachment.')
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = attachment.fileName || 'job-attachment.pdf'
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err.message || 'Failed to download attachment.')
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">Job Profiles</h1>
          <p className="mt-1 text-sm text-slate-500">
            Browse published campus job posts, review eligibility, and apply.
          </p>
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search company, role, or location..."
          className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 sm:w-72"
        />
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading published job posts...
        </div>
      ) : filteredDrives.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          No published job posts match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Job List */}
          <div className="space-y-3 lg:col-span-5">
            {filteredDrives.map((drive) => {
              const isSelected = selectedDrive?.id === drive.id
              return (
                <button
                  key={drive.id}
                  type="button"
                  onClick={() => setSelectedDriveId(drive.id)}
                  className={`w-full rounded-xl border p-4 text-left transition ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/40 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                        {drive.company?.name || 'Company'}
                      </p>
                      <h3 className="mt-0.5 text-base font-semibold text-slate-800">
                        {drive.title}
                      </h3>
                    </div>
                    {drive.hasApplied ? (
                      <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        {drive.applicationStatus || 'Applied'}
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                        {drive.status || 'Open'}
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>
                      Package:{' '}
                      <strong className="text-slate-700">
                        {drive.ctcRange || `${drive.packageLPA} LPA`}
                      </strong>
                    </span>
                    <span>Min CGPA: {drive.minCGPA ?? 0}</span>
                    <span>Deadline: {formatDate(drive.deadline)}</span>
                  </div>
                </button>
              )
            })}
          </div>

          {/* Selected Job Details */}
          {selectedDrive && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
              <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-blue-700">
                    {selectedDrive.company?.name}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-slate-900">
                    {selectedDrive.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-500">
                    {selectedDrive.location || selectedDrive.company?.location || 'Location not specified'}
                    {selectedDrive.jobType ? ` • ${selectedDrive.jobType}` : ''}
                    {selectedDrive.workMode ? ` • ${selectedDrive.workMode}` : ''}
                  </p>
                </div>

                {selectedDrive.hasApplied ? (
                  <span className="inline-flex shrink-0 items-center rounded-lg bg-emerald-50 px-4 py-2 text-sm font-semibold text-emerald-700">
                    Applied ({selectedDrive.applicationStatus || 'APPLIED'})
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={applyingId === selectedDrive.id}
                    onClick={() => handleApply(selectedDrive)}
                    className="shrink-0 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {applyingId === selectedDrive.id ? 'Applying...' : 'Apply Now'}
                  </button>
                )}
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 rounded-lg bg-slate-50 p-4 text-xs sm:grid-cols-3">
                <div>
                  <p className="text-slate-500">Compensation</p>
                  <p className="mt-0.5 font-semibold text-slate-800">
                    {selectedDrive.ctcRange || `${selectedDrive.packageLPA} LPA`}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Application Deadline</p>
                  <p className="mt-0.5 font-semibold text-slate-800">
                    {formatDate(selectedDrive.deadline)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500">Min CGPA</p>
                  <p className="mt-0.5 font-semibold text-slate-800">
                    {selectedDrive.minCGPA ?? 0}
                  </p>
                </div>
                {selectedDrive.tenthPercentage !== null &&
                  selectedDrive.tenthPercentage !== undefined && (
                    <div>
                      <p className="text-slate-500">Class 10 Min %</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {selectedDrive.tenthPercentage}%
                      </p>
                    </div>
                  )}
                {selectedDrive.twelfthPercentage !== null &&
                  selectedDrive.twelfthPercentage !== undefined && (
                    <div>
                      <p className="text-slate-500">Class 12 Min %</p>
                      <p className="mt-0.5 font-semibold text-slate-800">
                        {selectedDrive.twelfthPercentage}%
                      </p>
                    </div>
                  )}
                {selectedDrive.eligibleBatch && (
                  <div>
                    <p className="text-slate-500">Eligible Batch</p>
                    <p className="mt-0.5 font-semibold text-slate-800">
                      {selectedDrive.eligibleBatch}
                    </p>
                  </div>
                )}
              </div>

              {Array.isArray(selectedDrive.applicableCourses) &&
                selectedDrive.applicableCourses.length > 0 && (
                  <div className="mt-5">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Eligible Courses / Branches
                    </h4>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {selectedDrive.applicableCourses.map((course) => (
                        <span
                          key={course}
                          className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700"
                        >
                          {course}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

              {selectedDrive.companyProfile && (
                <div className="mt-5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    About the Company
                  </h4>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                    {selectedDrive.companyProfile}
                  </p>
                </div>
              )}

              {selectedDrive.roleDescription && (
                <div className="mt-5">
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Job Description
                  </h4>
                  <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                    {selectedDrive.roleDescription}
                  </p>
                </div>
              )}

              {Array.isArray(selectedDrive.requiredSkills) &&
                selectedDrive.requiredSkills.length > 0 && (
                  <div className="mt-5">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Required Skills
                    </h4>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {selectedDrive.requiredSkills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

              {Array.isArray(selectedDrive.attachments) &&
                selectedDrive.attachments.length > 0 && (
                  <div className="mt-5 border-t border-slate-200 pt-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Attachments
                    </h4>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {selectedDrive.attachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => handleDownloadAttachment(att)}
                          className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Download {att.fileName}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default StudentJobProfiles
