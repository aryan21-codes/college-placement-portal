
import { useState } from 'react'

const initialEducation = [
  {
    id: 'class10',
    level: 'Class 10 (SSLC)',
    institution: '',
    board: '',
    stream: 'Not Applicable',
    passingYear: '',
    percentage: '',
  },
  {
    id: 'class12',
    level: 'Class 12 (PUC)',
    institution: '',
    board: '',
    stream: '',
    passingYear: '',
    percentage: '',
  },
]

function PreviousEducation() {
  const [education, setEducation] = useState(initialEducation)
  const [savedEducation, setSavedEducation] = useState(initialEducation)
  const [isEditing, setIsEditing] = useState(false)

  const handleChange = (id, field, value) => {
    setEducation((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    )
  }

  const handleSave = (e) => {
    e.preventDefault()
    setSavedEducation(education)
    setIsEditing(false)
  }

  const handleCancel = () => {
    setEducation(savedEducation)
    setIsEditing(false)
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">
            Previous Education
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Add your school and pre-university academic qualifications.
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

      <form onSubmit={handleSave} className="mt-5 space-y-6">
        {education.map((item) => (
          <div
            key={item.id}
            className="rounded-lg border border-slate-200 p-4 sm:p-5"
          >
            <h4 className="mb-5 font-semibold text-slate-800">
              {item.level}
            </h4>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-slate-600">
                  School / College Name
                </label>
                {isEditing ? (
                  <input
                    type="text"
                    value={item.institution}
                    onChange={(e) => handleChange(item.id, 'institution', e.target.value)}
                    placeholder="Enter institution name"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                    required
                  />
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                    {item.institution || 'Not provided'}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-600">
                  Education Board
                </label>
                {isEditing ? (
                  <select
                    value={item.board}
                    onChange={(e) => handleChange(item.id, 'board', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                    required
                  >
                    <option value="">Select Board</option>
                    <option value="CBSE">CBSE</option>
                    <option value="ICSE">ICSE</option>
                    <option value="State Board">State Board</option>
                    <option value="ISC">ISC</option>
                    <option value="Other">Other</option>
                  </select>
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                    {item.board || 'Not provided'}
                  </p>
                )}
              </div>

              {item.id === 'class12' && (
                <div>
                  <label className="mb-2 block text-sm font-medium text-slate-600">
                    Stream
                  </label>
                  {isEditing ? (
                    <select
                      value={item.stream}
                      onChange={(e) => handleChange(item.id, 'stream', e.target.value)}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                      required
                    >
                      <option value="">Select Stream</option>
                      <option value="Science">Science</option>
                      <option value="Commerce">Commerce</option>
                      <option value="Arts / Humanities">Arts / Humanities</option>
                      <option value="Vocational">Vocational</option>
                      <option value="Other">Other</option>
                    </select>
                  ) : (
                    <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                      {item.stream || 'Not provided'}
                    </p>
                  )}
                </div>
              )}

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-600">
                  Year of Passing
                </label>
                {isEditing ? (
                  <input
                    type="number"
                    min="1990"
                    max="2035"
                    value={item.passingYear}
                    onChange={(e) => handleChange(item.id, 'passingYear', e.target.value)}
                    placeholder="e.g. 2022"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                    required
                  />
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                    {item.passingYear || 'Not provided'}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-slate-600">
                  Percentage (%)
                </label>
                {isEditing ? (
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={item.percentage}
                    onChange={(e) => handleChange(item.id, 'percentage', e.target.value)}
                    placeholder="e.g. 85.50"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-indigo-500"
                    required
                  />
                ) : (
                  <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm">
                    {item.percentage ? `${item.percentage}%` : 'Not provided'}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}

        {isEditing && (
          <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-5">
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700"
            >
              Save Changes
            </button>

            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        )}
      </form>
    </section>
  )
}

export default PreviousEducation
