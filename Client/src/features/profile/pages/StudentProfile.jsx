import { useState } from 'react'
import EducationDetails from './components/education/EducationDetails'

const profileSections = [
  'Basic Details',
  'Education Details',
  'Internship & Work Ex',
  'Skills, Subjects & Languages',
  'Position of Responsibilities',
  'Projects',
  'Accomplishments',
  'Volunteering',
  'Extra-curricular Activities',
  'Resume, Docs & Write-ups',
  'Guardians',
]

const mainNavigation = [
  { label: 'Home', icon: '⌂' },
  { label: 'Job Profiles', icon: '▱' },
  { label: 'My Profile', icon: '♙' },
  { label: 'Interviews', icon: '▣' },
  { label: 'Assessments', icon: '▤' },
  { label: 'Events', icon: '▦' },
  { label: 'Competitions', icon: '♜' },
  { label: 'Resume', icon: '▧' },
  { label: 'Launchpad', icon: '↗' },
]

function StudentProfile() {
  const [activeSection, setActiveSection] = useState('Basic Details')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Contact details
  const [contact, setContact] = useState({
    phone: '',
    personalEmail: '',
  })

  const [savedContact, setSavedContact] = useState({
    phone: '',
    personalEmail: '',
  })

  const [editingContact, setEditingContact] = useState(false)
  const [contactError, setContactError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  const handleContactChange = (e) => {
    const { name, value } = e.target

    setContact((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  const handleContactSave = (e) => {
    e.preventDefault()

    const phone = contact.phone.trim()
    const personalEmail = contact.personalEmail.trim()

    if (phone && !/^[6-9]\d{9}$/.test(phone)) {
      setContactError('Enter a valid 10-digit Indian mobile number.')
      return
    }

    if (
      personalEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalEmail)
    ) {
      setContactError('Enter a valid personal email address.')
      return
    }

    const updatedContact = {
      phone,
      personalEmail,
    }

    setContact(updatedContact)
    setSavedContact(updatedContact)
    setContactError('')
    setSuccessMessage('Contact details updated successfully.')
    setEditingContact(false)
  }

  const handleContactCancel = () => {
    setContact(savedContact)
    setContactError('')
    setSuccessMessage('')
    setEditingContact(false)
  }

  const openContactEditor = () => {
    setContact(savedContact)
    setContactError('')
    setSuccessMessage('')
    setEditingContact(true)
  }

  return (
    <div className="min-h-screen bg-white text-slate-800">

      {/* Header */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl font-bold text-indigo-600">≋</span>
          <h1 className="text-xl font-semibold">Profile</h1>
        </div>

        <div className="flex items-center gap-3 text-lg text-slate-600 sm:gap-6">
          <button type="button" aria-label="Settings">⚙</button>
          <button type="button" aria-label="Download">↓</button>

          <button
            type="button"
            aria-label="Notifications"
            className="relative"
          >
            ♧
            <span className="absolute -right-2 -top-2 rounded-full bg-red-500 px-1.5 text-xs text-white">
              32
            </span>
          </button>

          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-100 text-sm font-semibold text-indigo-700">
            S
          </div>
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-64px)]">

        {/* Main Superset Navigation */}
        <aside className="hidden w-24 shrink-0 border-r border-slate-200 bg-white md:flex md:flex-col md:items-center">
          <nav className="w-full flex-1 py-4">
            {mainNavigation.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  if (item.label === 'My Profile') {
                    setActiveSection('Basic Details')
                  }
                }}
                className={`flex min-h-[66px] w-full flex-col items-center justify-center gap-1 text-xs transition ${
                  item.label === 'My Profile'
                    ? 'border-l-4 border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span className="text-xl">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            ))}
          </nav>

          <button type="button" className="py-4 text-xs text-slate-500">
            ⓘ Help
          </button>
        </aside>

        {/* Profile Information Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white md:block">
          <div className="border-b border-slate-100 px-4 py-8 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-3xl">
              👤
            </div>

            <h2 className="mt-5 font-semibold text-slate-900">
              Student Name
            </h2>

            <p className="mt-1 text-sm text-slate-500">
              Superset ID: 0000000
            </p>
          </div>

          <nav className="space-y-1 px-3 py-4">
            {profileSections.map((section) => (
              <button
                key={section}
                type="button"
                onClick={() => {
                  setActiveSection(section)
                  setMobileMenuOpen(false)
                  setSuccessMessage('')
                }}
                className={`w-full rounded-md px-3 py-2.5 text-left text-sm transition ${
                  activeSection === section
                    ? 'bg-indigo-50 font-medium text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {section}

                {section === 'Accomplishments' && (
                  <span className="float-right">›</span>
                )}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-12 xl:px-16">

          {/* Mobile Profile Section Navigation */}
          <div className="mb-6 md:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-4 py-3 text-left font-medium"
            >
              {activeSection}
              <span>{mobileMenuOpen ? '▲' : '▼'}</span>
            </button>

            {mobileMenuOpen && (
              <nav className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
                {profileSections.map((section) => (
                  <button
                    key={section}
                    type="button"
                    onClick={() => {
                      setActiveSection(section)
                      setMobileMenuOpen(false)
                      setSuccessMessage('')
                    }}
                    className={`block w-full rounded-md px-3 py-2.5 text-left text-sm ${
                      activeSection === section
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    {section}
                  </button>
                ))}
              </nav>
            )}
          </div>

          {/* Active Profile Section */}
          <section>
            <h2 className="text-xl font-semibold text-slate-900">
              {activeSection}
            </h2>

            {activeSection === 'Basic Details' ? (
              <>
                {/* About */}
                <div className="mt-7 border-b border-slate-200 pb-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-lg font-semibold">About</h3>
                    <span className="text-emerald-600">●</span>
                    <span className="text-slate-400">❄</span>

                    <span className="rounded-md border border-slate-200 px-3 py-2 text-xs text-slate-600 shadow-sm">
                      Section is frozen. Edits are not allowed
                    </span>
                  </div>
                </div>

                {/* Basic Information */}
                <div className="space-y-5 py-5 text-sm">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[190px_1fr]">
                    <span className="text-slate-500">Full Name :</span>
                    <span>
                      Student Name
                      <span className="ml-2 text-indigo-700">
                        ♢ Synced with Aadhaar
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[190px_1fr]">
                    <span className="text-slate-500">Date of Birth :</span>
                    <span>
                      DD Month, YYYY
                      <span className="ml-2 text-indigo-700">
                        ♢ Synced with Aadhaar
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[190px_1fr]">
                    <span className="text-slate-500">Gender :</span>
                    <span>
                      Not provided
                      <span className="ml-2 text-indigo-700">
                        ♢ Synced with Aadhaar
                      </span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-[190px_1fr]">
                    <span className="text-slate-500">
                      Current/Latest College :
                    </span>
                    <span>
                      College Name
                      <button
                        type="button"
                        className="ml-2 text-indigo-700"
                      >
                        ✎ Edit
                      </button>
                    </span>
                  </div>
                </div>

                {/* Change Requests */}
                <section className="mt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <h2 className="text-lg font-semibold">
                      Change requests
                    </h2>

                    <button
                      type="button"
                      className="rounded-md border border-slate-200 px-4 py-2 text-sm hover:bg-slate-50"
                    >
                      + New request⌄
                    </button>
                  </div>

                  <div className="space-y-3 py-5 text-sm text-slate-500">
                    <p>
                      Your profile is locked. To change a locked detail,
                      send a request. Superset support or your placement
                      cell reviews it.
                    </p>

                    <p>You have not sent any change requests.</p>
                  </div>
                </section>

                {/* Contact Details */}
                <section className="mt-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <h2 className="text-lg font-semibold">
                      Contact Details
                    </h2>

                    {!editingContact && (
                      <button
                        type="button"
                        onClick={openContactEditor}
                        className="rounded-md border border-slate-200 px-4 py-2 text-sm text-indigo-700 hover:bg-indigo-50"
                      >
                        ✎ Edit Details
                      </button>
                    )}
                  </div>

                  {successMessage && (
                    <p className="mt-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                      {successMessage}
                    </p>
                  )}

                  {editingContact ? (
                    <form
                      onSubmit={handleContactSave}
                      className="max-w-xl space-y-5 py-5"
                    >
                      {/* Phone Number */}
                      <div>
                        <label
                          htmlFor="phone"
                          className="mb-2 block text-sm font-medium"
                        >
                          Phone Number
                        </label>

                        <div className="flex">
                          <span className="rounded-l-lg border border-r-0 border-slate-300 bg-slate-50 px-3 py-2 text-sm">
                            +91
                          </span>

                          <input
                            id="phone"
                            name="phone"
                            type="tel"
                            value={contact.phone}
                            onChange={handleContactChange}
                            placeholder="Enter 10-digit mobile number"
                            maxLength={10}
                            className="w-full rounded-r-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      {/* Personal Email */}
                      <div>
                        <label
                          htmlFor="personalEmail"
                          className="mb-2 block text-sm font-medium"
                        >
                          Personal Email Address
                        </label>

                        <input
                          id="personalEmail"
                          name="personalEmail"
                          type="email"
                          value={contact.personalEmail}
                          onChange={handleContactChange}
                          placeholder="Enter personal email address"
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                        />
                      </div>

                      {/* Validation Message */}
                      {contactError && (
                        <p className="text-sm text-red-600">
                          {contactError}
                        </p>
                      )}

                      {/* Form Buttons */}
                      <div className="flex flex-wrap gap-3">
                        <button
                          type="submit"
                          className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                        >
                          Save Changes
                        </button>

                        <button
                          type="button"
                          onClick={handleContactCancel}
                          className="rounded-lg border border-slate-300 px-5 py-2 text-sm hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-5 py-5 text-sm">
                      <div>
                        <p className="text-slate-500">Phone Number</p>
                        <p className="mt-1 font-medium text-slate-800">
                          {savedContact.phone
                            ? `+91 ${savedContact.phone}`
                            : '+91 XXXXX XXXXX'}
                        </p>
                      </div>

                      <div>
                        <p className="text-slate-500">
                          Primary Email Address
                        </p>
                        <p className="mt-1 font-medium text-slate-800">
                          student@college.edu
                          <span className="ml-2 text-emerald-600">●</span>
                        </p>
                      </div>

                      <div>
                        <p className="text-slate-500">
                          Personal Email Address
                        </p>
                        <p className="mt-1 font-medium text-slate-800">
                          {savedContact.personalEmail || 'Not provided'}
                        </p>
                      </div>
                    </div>
                  )}
                </section>
              </>
            ) : activeSection === 'Education Details' ? (
              <EducationDetails />
            ) : (
              <div className="mt-6 rounded-lg border border-slate-200 p-6">
                <h3 className="font-semibold text-slate-800">
                  {activeSection}
                </h3>

                <p className="mt-2 text-sm text-slate-500">
                  This section will contain its own profile form.
                  Fields, validation, and save options will be added
                  in the next development steps.
                </p>
              </div>
            )}
          </section>
        </main>
      </div>
    </div>
  )
}

export default StudentProfile