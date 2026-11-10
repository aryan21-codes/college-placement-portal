
import { useState } from 'react'

function AddExperienceModal({ onClose, onSave }) {
  const initialForm = {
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

  const [form, setForm] = useState(initialForm)
  const [error, setError] = useState('')

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target

    setForm((previous) => ({
      ...previous,
      [name]: type === 'checkbox' ? checked : value,
    }))
  }

  const handleSubmit = (event) => {
    event.preventDefault()

    if (
      !form.companyName.trim() ||
      !form.jobTitle.trim() ||
      !form.companySector ||
      !form.positionType ||
      !form.jobFunction ||
      !form.startDate ||
      (!form.currentlyWorking && !form.endDate)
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

    onSave(form)
    setForm(initialForm)
    setError('')
  }

  const inputClass =
    'w-full rounded-md border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500'

  const labelClass = 'mb-1.5 block text-sm font-medium text-gray-700'

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white shadow-xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-5">
          <div>
            <h2 className="text-xl font-semibold text-gray-800">
              Add New Experience
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              Enter your internship or work experience details.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-2xl text-gray-500 hover:text-gray-800"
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
              className="rounded-md border border-gray-300 px-5 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
            >
              Save Experience
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export default AddExperienceModal
