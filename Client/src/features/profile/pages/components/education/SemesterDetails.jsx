
import { useState } from 'react'

const initialSemesters = Array.from({ length: 8 }, (_, index) => ({
  id: index + 1,
  cgpa: '',
  sgpa: '',
  ongoingBacklogs: '',
  totalBacklogs: '',
}))

function SemesterDetails() {
  const [semesters, setSemesters] = useState(initialSemesters)
  const [savedSemesters, setSavedSemesters] = useState(initialSemesters)
  const [isEditing, setIsEditing] = useState(false)

  const rows = [
    { label: 'CGPA', field: 'cgpa' },
    { label: 'SGPA', field: 'sgpa' },
    { label: 'Ongoing Backlogs', field: 'ongoingBacklogs' },
    { label: 'Total Backlogs', field: 'totalBacklogs' },
  ]

  const handleChange = (id, field, value) => {
    setSemesters((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    )
  }

  const handleAdd = () => {
    setSemesters((previous) => [
      ...previous,
      {
        id: Date.now(),
        cgpa: '',
        sgpa: '',
        ongoingBacklogs: '',
        totalBacklogs: '',
      },
    ])
  }

  const handleDelete = (id) => {
    setSemesters((previous) =>
      previous.filter((item) => item.id !== id)
    )
  }

  const handleSave = () => {
    setSavedSemesters(semesters.map((item) => ({ ...item })))
    setIsEditing(false)
  }

  const handleCancel = () => {
    setSemesters(savedSemesters.map((item) => ({ ...item })))
    setIsEditing(false)
  }

  return (
    <div className="mt-6">
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          Semester Wise Scores
        </h4>

        {!isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            Edit Scores
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full min-w-[750px] border-collapse text-center text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="w-40 border-b border-r border-slate-200 px-4 py-3 text-left font-medium text-slate-600">
                Semester
              </th>

              {semesters.map((item, index) => (
                <th
                  key={item.id}
                  className="min-w-[90px] border-b border-r border-slate-200 px-3 py-3 font-medium text-slate-700"
                >
                  {index + 1}
                </th>
              ))}

              {isEditing && (
                <th className="w-24 border-b border-slate-200 px-3 py-3 font-medium text-slate-600">
                  Action
                </th>
              )}
            </tr>
          </thead>

          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={row.field}>
                <th className="border-b border-r border-slate-200 bg-slate-50 px-4 py-3 text-left font-medium text-slate-600">
                  {row.label}
                </th>

                {semesters.map((item) => (
                  <td
                    key={item.id}
                    className="border-b border-r border-slate-200 px-3 py-3 text-slate-700"
                  >
                    {isEditing ? (
                      <input
                        type="number"
                        min="0"
                        max={
                          row.field === 'cgpa' || row.field === 'sgpa'
                            ? '10'
                            : undefined
                        }
                        step={
                          row.field === 'cgpa' || row.field === 'sgpa'
                            ? '0.01'
                            : '1'
                        }
                        value={item[row.field]}
                        onChange={(e) =>
                          handleChange(item.id, row.field, e.target.value)
                        }
                        className="w-16 rounded border border-slate-300 px-1.5 py-1 text-center outline-none focus:border-indigo-500"
                      />
                    ) : (
                      item[row.field] || '—'
                    )}
                  </td>
                ))}

                {isEditing && rowIndex === 0 && (
                  <td
                    rowSpan={rows.length}
                    className="border-b border-slate-200 px-2 py-2 align-middle"
                  >
                    <div className="flex flex-col items-center gap-3">
                      {semesters.map((item, index) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="whitespace-nowrap text-xs font-medium text-red-600 hover:text-red-700"
                        >
                          Delete {index + 1}
                        </button>
                      ))}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isEditing && (
        <div className="mt-4 flex flex-wrap gap-3">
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
    </div>
  )
}

export default SemesterDetails
