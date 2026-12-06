
import { useEffect, useState } from 'react'
import api from '../../../../../services/studentApi'

const createEmptySemesters = (results = []) => {
  const savedRows = results.map((item) => ({
    id: item.id,
    semesterNumber: item.semesterNumber,
    cgpa: item.cgpa?.toString() ?? '',
    sgpa: item.sgpa?.toString() ?? '',
    ongoingBacklogs: item.ongoingBacklogs?.toString() ?? '0',
    totalBacklogs: item.totalBacklogs?.toString() ?? '0',
  }))

  const existingNumbers = new Set(
    savedRows.map((item) => item.semesterNumber)
  )

  for (let number = 1; number <= 8; number += 1) {
    if (!existingNumbers.has(number)) {
      savedRows.push({
        id: `new-${number}`,
        semesterNumber: number,
        cgpa: '',
        sgpa: '',
        ongoingBacklogs: '',
        totalBacklogs: '',
      })
    }
  }

  return savedRows.sort(
    (a, b) => a.semesterNumber - b.semesterNumber
  )
}

function SemesterDetails({ educationId, initialResults = [], onSaved }) {
  const [semesters, setSemesters] = useState(() =>
    createEmptySemesters(initialResults)
  )
  const [savedSemesters, setSavedSemesters] = useState(() =>
    createEmptySemesters(initialResults)
  )
  const [isEditing, setIsEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  useEffect(() => {
    const updated = createEmptySemesters(initialResults)
    setSemesters(updated)
    setSavedSemesters(updated)
  }, [initialResults])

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
    const nextNumber =
      Math.max(0, ...semesters.map((item) => item.semesterNumber)) + 1

    if (nextNumber > 12) {
      setError('A maximum of 12 semesters is allowed.')
      return
    }

    setError('')
    setSemesters((previous) => [
      ...previous,
      {
        id: `new-${Date.now()}`,
        semesterNumber: nextNumber,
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

  const handleSave = async () => {
    setError('')
    setSuccess('')

    if (!educationId) {
      setError('Save your current course details before adding semester scores.')
      return
    }

    const enteredRows = semesters.filter((item) =>
      [item.sgpa, item.cgpa, item.ongoingBacklogs, item.totalBacklogs]
        .some((value) => value !== '')
    )

    for (const item of enteredRows) {
      if (item.sgpa === '' || item.cgpa === '') {
        setError(
          `Enter both SGPA and CGPA for semester ${item.semesterNumber}.`
        )
        return
      }

      if (
        Number(item.sgpa) < 0 ||
        Number(item.sgpa) > 10 ||
        Number(item.cgpa) < 0 ||
        Number(item.cgpa) > 10
      ) {
        setError(
          `SGPA and CGPA must be between 0 and 10 for semester ${item.semesterNumber}.`
        )
        return
      }

      if (
        Number(item.ongoingBacklogs || 0) < 0 ||
        Number(item.totalBacklogs || 0) < 0
      ) {
        setError('Backlog counts cannot be negative.')
        return
      }
    }

    try {
      setSaving(true)

      const currentIds = new Set(
        semesters
          .filter((item) => typeof item.id === 'string' &&
            !item.id.startsWith('new-') === true)
          .map((item) => item.id)
      )

      const removedResults = savedSemesters.filter(
        (item) =>
          typeof item.id === 'string' &&
          !item.id.startsWith('new-') &&
          !currentIds.has(item.id)
      )

      for (const item of removedResults) {
        await api.semesterResults.remove(item.id)
      }

      if (enteredRows.length > 0) {
        await api.semesterResults.bulk({
          educationId,
          results: enteredRows.map((item) => ({
            semesterNumber: item.semesterNumber,
            sgpa: Number(item.sgpa),
            cgpa: Number(item.cgpa),
            ongoingBacklogs: Number(item.ongoingBacklogs || 0),
            totalBacklogs: Number(item.totalBacklogs || 0),
          })),
        })
      }

      if (onSaved) await onSaved()

      setIsEditing(false)
      setSuccess('Semester scores saved successfully.')
    } catch (err) {
      setError(err.message || 'Unable to save semester scores.')
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    const restored = savedSemesters.map((item) => ({ ...item }))
    setSemesters(restored)
    setIsEditing(false)
    setError('')
    setSuccess('')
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
            onClick={() => {
              setError('')
              setSuccess('')
              setIsEditing(true)
            }}
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            Edit Scores
          </button>
        )}
      </div>

      {!educationId && (
        <p className="mb-3 text-sm text-slate-500">
          Add and save your current course details first to enter semester scores.
        </p>
      )}

      <div className="overflow-x-auto rounded-md border border-slate-200">
        <table className="w-full min-w-[750px] border-collapse text-center text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="w-40 border-b border-r border-slate-200 px-4 py-3 text-left font-medium text-slate-600">
                Semester
              </th>

              {semesters.map((item) => (
                <th
                  key={item.id}
                  className="min-w-[90px] border-b border-r border-slate-200 px-3 py-3 font-medium text-slate-700"
                >
                  {item.semesterNumber}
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
                      {semesters.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleDelete(item.id)}
                          className="whitespace-nowrap text-xs font-medium text-red-600 hover:text-red-700"
                        >
                          Delete {item.semesterNumber}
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
            disabled={semesters.length >= 12}
            className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
          >
            + Add Semester
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !educationId}
            className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>

          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="rounded-lg border border-slate-300 px-5 py-2 text-sm hover:bg-slate-50"
          >
            Cancel
          </button>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
      {success && <p className="mt-3 text-sm text-green-600">{success}</p>}
    </div>
  )
}

export default SemesterDetails
