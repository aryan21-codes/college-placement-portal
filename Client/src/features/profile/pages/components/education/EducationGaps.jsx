
import { useState } from 'react'

function EducationGaps() {
  const [gaps, setGaps] = useState([])
  const [savedGaps, setSavedGaps] = useState([])
  const [isEditing, setIsEditing] = useState(false)

  const handleChange = (id, field, value) => {
    setGaps((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    )
  }

  const handleAdd = () => {
    setGaps((previous) => [
      ...previous,
      {
        id: Date.now(),
        fromYear: '',
        toYear: '',
        reason: '',
      },
    ])
  }

  const handleDelete = (id) => {
    setGaps((previous) => previous.filter((item) => item.id !== id))
  }

  const handleSave = (e) => {
    e.preventDefault()

    for (const gap of gaps) {
      if (
        !gap.fromYear ||
        !gap.toYear ||
        Number(gap.fromYear) > Number(gap.toYear) ||
        !gap.reason.trim()
      ) {
        return
      }
    }

    setSavedGaps(gaps.map((gap) => ({ ...gap })))
    setIsEditing(false)
  }

  const handleCancel = () => {
    setGaps(savedGaps.map((gap) => ({ ...gap })))
    setIsEditing(false)
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">
            Education Gaps
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Provide details if you had any gap in your education.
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

      <form onSubmit={handleSave} className="mt-5">
        {gaps.length === 0 && !isEditing ? (
          <div className="rounded-lg bg-slate-50 px-4 py-6 text-center">
            <p className="text-sm font-medium text-slate-700">
              No education gaps added.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              If you had a gap in your education, you can add it here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {gaps.map((gap, index) => (
              <div
                key={gap.id}
                className="rounded-lg border border-slate-200 p-4"
              >
                <div className="mb-4 flex items-center justify-between">
                  <h4 className="font-medium text-slate-800">
                    Education Gap {index + 1}
                  </h4>

                  {isEditing && (
                    <button
                      type="button"
                      onClick={() => handleDelete(gap.id)}
                      className="text-sm font-medium text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-600">
                      From Year
                    </label>
                    {isEditing ? (
                      <input
                        type="number"
                        min="1990"
                        max="2035"
                        required
                        value={gap.fromYear}
                        onChange={(e) =>
                          handleChange(gap.id, 'fromYear', e.target.value)
                        }
                        placeholder="e.g. 2022"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                      />
                    ) : (
                      <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                        {gap.fromYear}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="mb-2 block text-sm font-medium text-slate-600">
                      To Year
                    </label>
                    {isEditing ? (
                      <input
                        type="number"
                        min="1990"
                        max="2035"
                        required
                        value={gap.toYear}
                        onChange={(e) =>
                          handleChange(gap.id, 'toYear', e.target.value)
                        }
                        placeholder="e.g. 2023"
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                      />
                    ) : (
                      <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                        {gap.toYear}
                      </p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label className="mb-2 block text-sm font-medium text-slate-600">
                      Reason for Education Gap
                    </label>
                    {isEditing ? (
                      <textarea
                        required
                        rows={3}
                        value={gap.reason}
                        onChange={(e) =>
                          handleChange(gap.id, 'reason', e.target.value)
                        }
                        placeholder="Briefly explain the reason for the gap..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                      />
                    ) : (
                      <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                        {gap.reason}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {isEditing && (
          <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-200 pt-5">
            <button
              type="button"
              onClick={handleAdd}
              className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
            >
              + Add Education Gap
            </button>

            <button
              type="submit"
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
      </form>
    </section>
  )
}

export default EducationGaps
