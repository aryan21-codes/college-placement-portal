
import { useState } from 'react'

function CurrentCourse() {
  const [isEditing, setIsEditing] = useState(false)

  const [course, setCourse] = useState({
    college: 'CMR Institute of Technology',
    university: 'Visvesvaraya Technological University',
    degree: 'Bachelor of Engineering',
    branch: 'Information Science and Engineering',
    admissionYear: '2024',
    graduationYear: '2028',
    currentSemester: '5th Semester',
    courseStatus: 'Pursuing',
  })

  const [savedCourse, setSavedCourse] = useState(course)

  const handleChange = (e) => {
    const { name, value } = e.target

    setCourse((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  const handleSave = (e) => {
    e.preventDefault()
    setSavedCourse(course)
    setIsEditing(false)
  }

  const handleCancel = () => {
    setCourse(savedCourse)
    setIsEditing(false)
  }

  const fields = [
    { label: 'College / Institution', name: 'college' },
    { label: 'University', name: 'university' },
    { label: 'Degree', name: 'degree' },
    { label: 'Branch / Specialization', name: 'branch' },
    { label: 'Admission Year', name: 'admissionYear' },
    { label: 'Expected Graduation Year', name: 'graduationYear' },
    { label: 'Current Semester', name: 'currentSemester' },
    { label: 'Course Status', name: 'courseStatus' },
  ]

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">
            Current / Most Recent Course
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Your ongoing academic qualification details.
          </p>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-50"
          >
            ✎ Edit Info
          </button>
        )}
      </div>

      <form onSubmit={handleSave} className="mt-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {fields.map((field) => (
            <div key={field.name}>
              <label className="mb-2 block text-sm font-medium text-slate-600">
                {field.label}
              </label>

              {isEditing ? (
                <input
                  type="text"
                  name={field.name}
                  value={course[field.name]}
                  onChange={handleChange}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  required
                />
              ) : (
                <p className="rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-800">
                  {savedCourse[field.name]}
                </p>
              )}
            </div>
          ))}
        </div>

        {isEditing && (
          <div className="mt-6 flex flex-wrap gap-3 border-t border-slate-200 pt-5">
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-indigo-700"
            >
              Save Changes
            </button>

            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        )}
      </form>
    </section>
  )
}

export default CurrentCourse

