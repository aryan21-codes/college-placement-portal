import { useState } from 'react'

function buildInitialForm(experience) {
  if (!experience) {
    return {
      companyName: '',
      companySector: '',
      jobTitle: '',
      jobLocation: '',
      positionType: '',
      jobFunction: '',
      tags: '',
      startDate: '',
      endDate: '',
      currentlyWorking: false,
      salaryRange: '',
      description: '',
    }
  }

  return {
    companyName: experience.companyName || '',
    companySector: experience.companySector || '',
    jobTitle: experience.jobTitle || '',
    jobLocation: experience.jobLocation || '',
    positionType: experience.positionType || '',
    jobFunction: experience.jobFunction || '',
    tags: Array.isArray(experience.tags)
      ? experience.tags.join(', ')
      : experience.tags || '',
    startDate: experience.startDate || '',
    endDate: experience.currentlyWorking ? '' : experience.endDate || '',
    currentlyWorking: Boolean(experience.currentlyWorking),
    salaryRange: experience.salaryRange || '',
    description: experience.description || '',
  }
}

function formatSubmitError(err) {
  if (Array.isArray(err?.details) && err.details.length > 0) {
    const detailMessages = err.details
      .map((item) => item?.message)
      .filter(Boolean)

    if (detailMessages.length > 0) {
      return detailMessages.join(' ')
    }
  }

  return err?.message || 'Failed to save experience. Please try again.'
}

function AddExperienceModal({ experience = null, onClose, onSave }) {
  const isEditing = Boolean(experience?.id)
  const [form, setForm] = useState(() => buildInitialForm(experience))
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target

    setForm((previous) => {
      if (name === 'currentlyWorking') {
        return {
          ...previous,
          currentlyWorking: checked,
          endDate: checked ? '' : previous.endDate,
        }
      }

      return {
        ...previous,
        [name]: type === 'checkbox' ? checked : value,
      }
    })
  }

  const handleSubmit = async (event) => {
    event.preventDefault()

    if (
      !form.companyName.trim() ||
      !form.jobTitle.trim() ||
      !form.companySector ||
      !form.positionType ||
      !form.jobFunction ||
      !form.startDate
    ) {
      setError('Please complete all required fields.')
      return
    }

    if (
      form.endDate &&
      !form.currentlyWorking &&
      form.endDate < form.startDate
    ) {
      setError('End date cannot be earlier than start date.')
      return
    }

    const parsedTags = form.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)

    const payload = {
      companyName: form.companyName.trim(),
      companySector: form.companySector,
      jobTitle: form.jobTitle.trim(),
      jobLocation: form.jobLocation.trim() || null,
      positionType: form.positionType,
      jobFunction: form.jobFunction,
      tags: parsedTags,
      salaryStipendRange: form.salaryRange || null,
      startDate: form.startDate,
      endDate: form.currentlyWorking ? null : form.endDate || null,
      isCurrent: Boolean(form.currentlyWorking),
      description: form.description.trim() || null,
    }

    setError('')
    setSubmitting(true)

    try {
      await onSave(payload)
    } catch (err) {
      setError(formatSubmitError(err))
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass =
    'w-full rounded-md border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 disabled:bg-gray-100 disabled:text-gray-400'

  const labelClass = 'mb-1.5 block text-sm font-medium text-gray-700'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-5">
          <div>
            <h2 className="text-xl font-semibold text-gray-800">
              {isEditing ? 'Edit Experience' : 'Add New Experience'}
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Enter your internship or work experience details.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="text-2xl text-gray-500 hover:text-gray-800 disabled:opacity-50"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-6">
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div>
              <label className={labelClass}>Company Name *</label>
              <input
                name="companyName"
                value={form.companyName}
                onChange={handleChange}
                placeholder="Enter company name"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Company Sector *</label>
              <select
                name="companySector"
                value={form.companySector}
                onChange={handleChange}
                className={inputClass}
              >
                <option value="">Select sector</option>
                <option value="IT / Software">IT / Software</option>
                <option value="Finance">Finance</option>
                <option value="Education">Education</option>
                <option value="Healthcare">Healthcare</option>
                <option value="Manufacturing">Manufacturing</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Job Title *</label>
              <input
                name="jobTitle"
                value={form.jobTitle}
                onChange={handleChange}
                placeholder="e.g. Software Developer Intern"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Job Location</label>
              <input
                name="jobLocation"
                value={form.jobLocation}
                onChange={handleChange}
                placeholder="e.g. Bengaluru"
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Position Type *</label>
              <select
                name="positionType"
                value={form.positionType}
                onChange={handleChange}
                className={inputClass}
              >
                <option value="">Select position type</option>
                <option value="Internship">Internship</option>
                <option value="Full-time">Full-time</option>
                <option value="Part-time">Part-time</option>
                <option value="Contract">Contract</option>
                <option value="Freelance">Freelance</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Job Function *</label>
              <select
                name="jobFunction"
                value={form.jobFunction}
                onChange={handleChange}
                className={inputClass}
              >
                <option value="">Select job function</option>
                <option value="Engineering">Engineering</option>
                <option value="Data Science">Data Science</option>
                <option value="Design">Design</option>
                <option value="Marketing">Marketing</option>
                <option value="Human Resources">Human Resources</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Tags</label>
              <input
                name="tags"
                value={form.tags}
                onChange={handleChange}
                placeholder="e.g. React, Python, Java"
                className={inputClass}
              />
              <p className="mt-1 text-xs text-gray-500">
                Separate multiple tags with commas.
              </p>
            </div>

            <div>
              <label className={labelClass}>Salary / Stipend Range</label>
              <select
                name="salaryRange"
                value={form.salaryRange}
                onChange={handleChange}
                className={inputClass}
              >
                <option value="">Select salary range</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Below ₹10,000/month">Below ₹10,000/month</option>
                <option value="₹10,000–₹25,000/month">₹10,000–₹25,000/month</option>
                <option value="₹25,000–₹50,000/month">₹25,000–₹50,000/month</option>
                <option value="Above ₹50,000/month">Above ₹50,000/month</option>
                <option value="Not disclosed">Not disclosed</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Start Date *</label>
              <input
                type="date"
                name="startDate"
                value={form.startDate}
                onChange={handleChange}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>End Date</label>
              <input
                type="date"
                name="endDate"
                value={form.endDate}
                onChange={handleChange}
                disabled={form.currentlyWorking}
                className={inputClass}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              name="currentlyWorking"
              checked={form.currentlyWorking}
              onChange={handleChange}
              className="h-4 w-4 accent-blue-600"
            />
            I currently work here
          </label>

          <div>
            <label className={labelClass}>Description</label>
            <textarea
              name="description"
              value={form.description}
              onChange={handleChange}
              rows={4}
              placeholder="Describe your responsibilities, projects and achievements..."
              className={inputClass}
            />
          </div>

          {error && (
            <p className="text-sm text-red-600" role="alert">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t pt-5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-md border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : isEditing
                  ? 'Update Experience'
                  : 'Save Experience'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AddExperienceModal
