
import { useState } from 'react'
import SemesterDetails from './SemesterDetails'

function CurrentCourse() {
  const [isEditing, setIsEditing] = useState(false)

  const [course, setCourse] = useState({
    college: 'CMR Institute of Technology',
    university: 'Visvesvaraya Technological University',
    degree: 'Bachelor of Engineering',
    department: 'Information Science and Engineering',
    branch: 'Information Science and Engineering',
    admissionYear: '2024',
    graduationYear: '2028',
    currentSemester: '5th Semester',
    institutionalRollNo: '',
    cgpa: '',
    percentage: '',
  })

  const [savedCourse, setSavedCourse] = useState({ ...course })

  const handleChange = (e) => {
    const { name, value } = e.target

    setCourse((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  const handleSave = (e) => {
    e.preventDefault()
    setSavedCourse({ ...course })
    setIsEditing(false)
  }

  const handleCancel = () => {
    setCourse({ ...savedCourse })
    setIsEditing(false)
  }

  const fields = [
    { label: 'Institution', name: 'college' },
    { label: 'University', name: 'university' },
    { label: 'Department', name: 'department' },
    { label: 'Program / Degree', name: 'degree' },
    { label: 'Branch / Specialization', name: 'branch' },
    { label: 'Current Semester', name: 'currentSemester' },
    { label: 'Institutional Roll No.', name: 'institutionalRollNo' },
    { label: 'Passout Batch', name: 'graduationYear' },
  ]

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">

      {/* Course Header */}
      <div className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-5 lg:flex-row lg:items-start">

        <div className="flex gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-2xl">
            🎓
          </div>

          <div>
            <h3 className="text-lg font-semibold text-slate-800">
              Current / Most Recent Course
            </h3>

            <p className="mt-1 text-sm font-medium text-slate-700">
              {savedCourse.branch}
            </p>

            <p className="mt-1 text-xs text-slate-500">
              {savedCourse.admissionYear} – {savedCourse.graduationYear}
            </p>
          </div>
        </div>

        {/* CGPA and Percentage */}
        <div className="flex flex-wrap items-center gap-5 lg:justify-end">
          <div>
            <p className="text-xs text-slate-500">CGPA</p>
            <p className="mt-1 text-lg font-semibold text-slate-800">
              {savedCourse.cgpa || '—'}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-500">Percentage</p>
            <p className="mt-1 text-lg font-semibold text-slate-800">
              {savedCourse.percentage
                ? `${savedCourse.percentage}%`
                : '—'}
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
      </div>

      {/* Course Information */}
      <form onSubmit={handleSave}>
        <div className="mt-5 grid grid-cols-1 gap-x-10 gap-y-5 sm:grid-cols-2">

          {fields.map((field) => (
            <div key={field.name}>
              <p className="mb-1 text-xs font-medium text-slate-500">
                {field.label}
              </p>

              {isEditing ? (
                <input
                  type="text"
                  name={field.name}
                  value={course[field.name]}
                  onChange={handleChange}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              ) : (
                <p className="text-sm font-medium text-slate-800">
                  {savedCourse[field.name] || '—'}
                </p>
              )}
            </div>
          ))}

          {/* CGPA Input */}
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">
              CGPA
            </p>

            {isEditing ? (
              <input
                type="number"
                name="cgpa"
                min="0"
                max="10"
                step="0.01"
                value={course.cgpa}
                onChange={handleChange}
                placeholder="Enter CGPA"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            ) : (
              <p className="text-sm font-medium text-slate-800">
                {savedCourse.cgpa || '—'}
              </p>
            )}
          </div>

          {/* Percentage Input */}
          <div>
            <p className="mb-1 text-xs font-medium text-slate-500">
              Percentage
            </p>

            {isEditing ? (
              <input
                type="number"
                name="percentage"
                min="0"
                max="100"
                step="0.01"
                value={course.percentage}
                onChange={handleChange}
                placeholder="Enter percentage"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
              />
            ) : (
              <p className="text-sm font-medium text-slate-800">
                {savedCourse.percentage
                  ? `${savedCourse.percentage}%`
                  : '—'}
              </p>
            )}
          </div>

        </div>

        {isEditing && (
          <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-200 pt-5">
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

      {/* Semester Scores */}
      <SemesterDetails />

    </section>
  )
}

export default CurrentCourse
