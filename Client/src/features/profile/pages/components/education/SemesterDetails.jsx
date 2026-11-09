
import { useState } from 'react'

const initialSemesters = [
  { id: 1, semester: '1st Semester', academicYear: '2024–25', sgpa: '7.6', backlogs: '0', status: 'Passed' },
  { id: 2, semester: '2nd Semester', academicYear: '2024–25', sgpa: '8.2', backlogs: '0', status: 'Passed' },
  { id: 3, semester: '3rd Semester', academicYear: '2025–26', sgpa: '7.6', backlogs: '0', status: 'Passed' },
  { id: 4, semester: '4th Semester', academicYear: '2025–26', sgpa: '6.9', backlogs: '0', status: 'Passed' },
  { id: 5, semester: '5th Semester', academicYear: '2026–27', sgpa: '', backlogs: '0', status: 'Pursuing' },
]

function SemesterDetails() {
  const [semesters, setSemesters] = useState(initialSemesters)
  const [savedSemesters, setSavedSemesters] = useState(initialSemesters)
  const [isEditing, setIsEditing] = useState(false)

  const handleChange = (id, field, value) => {
    setSemesters((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    )
  }

  const handleAdd = () => {
    const nextSemester = semesters.length + 1

    setSemesters((previous) => [
      ...previous,
      {
        id: Date.now(),
        semester: `${nextSemester}${nextSemester === 1 ? 'st' : nextSemester === 2 ? 'nd' : nextSemester === 3 ? 'rd' : 'th'} Semester`,
        academicYear: '',
        sgpa: '',
        backlogs: '0',
        status: 'Pursuing',
      },
    ])
  }

  const handleDelete = (id) => {
    setSemesters((previous) => previous.filter((item) => item.id !== id))
  }

  const handleSave = () => {
    setSavedSemesters(semesters)
    setIsEditing(false)
  }

  const handleCancel = () => {
    setSemesters(savedSemesters)
    setIsEditing(false)
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">
            Semester Details
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Your semester-wise academic performance.
          </p>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            ✎ Edit Info
          </button>
        )}
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[650px] text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-3 py-3 font-medium">Semester</th>
              <th className="px-3 py-3 font-medium">Academic Year</th>
              <th className="px-3 py-3 font-medium">SGPA</th>
              <th className="px-3 py-3 font-medium">Backlogs</th>
              <th className="px-3 py-3 font-medium">Status</th>
              {isEditing && <th className="px-3 py-3 font-medium">Action</th>}
            </tr>
          </thead>

          <tbody>
            {semesters.map((item) => (
              <tr key={item.id} className="border-b border-slate-100">
                <td className="px-3 py-3">
                  {isEditing ? (
                    <input
                      value={item.semester}
                      onChange={(e) => handleChange(item.id, 'semester', e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-2"
                    />
                  ) : item.semester}
                </td>

                <td className="px-3 py-3">
                  {isEditing ? (
                    <input
                      value={item.academicYear}
                      onChange={(e) => handleChange(item.id, 'academicYear', e.target.value)}
                      placeholder="2024–25"
                      className="w-full rounded border border-slate-300 px-2 py-2"
                    />
                  ) : item.academicYear || '—'}
                </td>

                <td className="px-3 py-3">
                  {isEditing ? (
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.01"
                      value={item.sgpa}
                      onChange={(e) => handleChange(item.id, 'sgpa', e.target.value)}
                      placeholder="SGPA"
                      className="w-24 rounded border border-slate-300 px-2 py-2"
                    />
                  ) : item.sgpa || '—'}
                </td>

                <td className="px-3 py-3">
                  {isEditing ? (
                    <input
                      type="number"
                      min="0"
                      value={item.backlogs}
                      onChange={(e) => handleChange(item.id, 'backlogs', e.target.value)}
                      className="w-20 rounded border border-slate-300 px-2 py-2"
                    />
                  ) : item.backlogs}
                </td>

                <td className="px-3 py-3">
                  {isEditing ? (
                    <select
                      value={item.status}
                      onChange={(e) => handleChange(item.id, 'status', e.target.value)}
                      className="rounded border border-slate-300 px-2 py-2"
                    >
                      <option>Passed</option>
                      <option>Failed</option>
                      <option>Pursuing</option>
                    </select>
                  ) : (
                    <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                      item.status === 'Passed'
                        ? 'bg-emerald-50 text-emerald-700'
                        : item.status === 'Failed'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-700'
                    }`}>
                      {item.status}
                    </span>
                  )}
                </td>

                {isEditing && (
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="text-red-600 hover:text-red-700"
                    >
                      Delete
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isEditing && (
        <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-200 pt-5">
          <button
            type="button"
            onClick={handleAdd}
            className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            + Add Semester
          </button>

          <button
            type="button"
            onClick={handleSave}
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
          >
            Save Changes
          </button>

          <button
            type="button"
            onClick={handleCancel}
            className="rounded-lg border border-slate-300 px-5 py-2 text-sm hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  )
}

export default SemesterDetails
