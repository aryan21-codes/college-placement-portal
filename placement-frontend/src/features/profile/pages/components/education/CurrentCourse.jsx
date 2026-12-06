
import { useCallback, useEffect, useState } from 'react'
import api from '../../../../../services/studentApi'
import SemesterDetails from './SemesterDetails'

const emptyCourse = {
  college: '',
  university: '',
  degree: '',
  department: '',
  branch: '',
  admissionYear: '',
  graduationYear: '',
  currentSemester: '',
  institutionalRollNo: '',
  cgpa: '',
  percentage: '',
}

function getSemesterNumber(value) {
  if (!value) return ''
  const match = String(value).match(/\d+/)
  return match ? match[0] : ''
}

function CurrentCourse() {
  const [course, setCourse] = useState(emptyCourse)
  const [savedCourse, setSavedCourse] = useState(emptyCourse)
  const [educationId, setEducationId] = useState(null)
  const [semesterResults, setSemesterResults] = useState([])
  const [isEditing, setIsEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const loadEducation = useCallback(async (showLoading = true) => {
    try {
      if (showLoading) setLoading(true)

      const response = await api.students.myEducation()
      const records = Array.isArray(response.data) ? response.data : []

      const record = records.find(
        (item) => item.type === 'UNDERGRADUATE'
      )

      if (!record) {
        setEducationId(null)
        setSemesterResults([])
        setCourse(emptyCourse)
        setSavedCourse(emptyCourse)
        return
      }

      const loaded = {
        college: record.institutionName || '',
        university: record.boardOrUniversity || '',
        degree: record.degree || '',
        department: record.department || '',
        branch: record.branch || '',
        admissionYear: record.startYear?.toString() || '',
        graduationYear: record.endYear?.toString() || '',
        currentSemester: getSemesterNumber(record.currentSemester),
        institutionalRollNo:record.institutionalRollNo || record.rollNumber || record.institutional_roll_no || '',
        cgpa: record.cgpa?.toString() || '',
        percentage: record.percentage?.toString() || '',
      }

      setEducationId(record.id)
      setSemesterResults(
        Array.isArray(record.semesterResults)
          ? record.semesterResults
          : []
      )
      setCourse(loaded)
      setSavedCourse(loaded)
    } catch (err) {
      setError(err.message || 'Unable to load education details.')
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadEducation()
  }, [loadEducation])

  const handleChange = (e) => {
    const { name, value } = e.target
    setCourse((previous) => ({ ...previous, [name]: value }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setError('')

    if (!course.college.trim() || !course.degree.trim()) {
      setError('Institution and degree are required.')
      return
    }

    if (
      (course.cgpa !== '' &&
        (Number(course.cgpa) < 0 || Number(course.cgpa) > 10)) ||
      (course.percentage !== '' &&
        (Number(course.percentage) < 0 || Number(course.percentage) > 100))
    ) {
      setError('Enter a valid CGPA (0–10) and percentage (0–100).')
      return
    }

    try {
      setSaving(true)

      const payload = {
        institutionName: course.college.trim(),
        boardOrUniversity: course.university.trim() || undefined,
        degreeOrProgram: course.degree.trim(),
        educationType: 'UNDERGRADUATE',
        department: course.department.trim() || undefined,
        branch: course.branch.trim() || undefined,
        startYear: course.admissionYear
          ? Number(course.admissionYear)
          : undefined,
        endYear: course.graduationYear
          ? Number(course.graduationYear)
          : undefined,
        currentSemester: course.currentSemester
          ? Number(course.currentSemester)
          : undefined,
        institutionalRollNo: course.institutionalRollNo.trim() || undefined,
        cgpa: course.cgpa === '' ? undefined : Number(course.cgpa),
        percentage:
          course.percentage === '' ? undefined : Number(course.percentage),
      }

      if (educationId) {
        await api.education.update(educationId, payload)
      } else {
        await api.education.create(payload)
      }

      await loadEducation(false)
      setIsEditing(false)
    } catch (err) {
      setError(err.message || 'Unable to save education details.')
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setCourse({ ...savedCourse })
    setIsEditing(false)
    setError('')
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
    { label: 'Admission Year', name: 'admissionYear' },
  ]

  if (loading) {
    return (
      <p className="p-5 text-sm text-slate-500">
        Loading education details...
      </p>
    )
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-col justify-between gap-5 border-b border-slate-200 pb-5 lg:flex-row lg:items-start">
        <div>
          <h3 className="text-lg font-semibold text-slate-800">
            Current / Most Recent Course
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {savedCourse.branch || savedCourse.degree || 'Course details not added'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {savedCourse.admissionYear} – {savedCourse.graduationYear}
          </p>
        </div>

        {!isEditing && (
          <button
            type="button"
            onClick={() => setIsEditing(true)}
            className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            {educationId ? 'Edit Info' : 'Add Course Details'}
          </button>
        )}
      </div>

      <form onSubmit={handleSave}>
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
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
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              ) : (
                <p className="text-sm font-medium text-slate-800">
                  {savedCourse[field.name] || '—'}
                </p>
              )}
            </div>
          ))}

          {['cgpa', 'percentage'].map((field) => (
            <div key={field}>
              <p className="mb-1 text-xs font-medium text-slate-500">
                {field.toUpperCase()}
              </p>

              {isEditing ? (
                <input
                  type="number"
                  min="0"
                  max={field === 'cgpa' ? '10' : '100'}
                  step="0.01"
                  name={field}
                  value={course[field]}
                  onChange={handleChange}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                />
              ) : (
                <p className="text-sm font-medium text-slate-800">
                  {savedCourse[field] || '—'}
                  {field === 'percentage' && savedCourse[field] ? '%' : ''}
                </p>
              )}
            </div>
          ))}
        </div>

        {error && (
          <p className="mt-4 text-sm text-red-600">{error}</p>
        )}

        {isEditing && (
          <div className="mt-5 flex gap-3 border-t border-slate-200 pt-5">
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>

            <button
              type="button"
              onClick={handleCancel}
              className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm text-slate-600"
            >
              Cancel
            </button>
          </div>
        )}
      </form>

      <SemesterDetails
        educationId={educationId}
        initialResults={semesterResults}
        onSaved={() => loadEducation(false)}
      />
    </section>
  )
}

export default CurrentCourse
