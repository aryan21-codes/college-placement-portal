import { useEffect, useState } from 'react'
import api from '../../../services/api'
import EducationDetails from './components/education/EducationDetails'
import InternshipWorkExperience from './components/internship/InternshipWorkExperience'
import SkillsSubjectsLanguages from './components/skills/SkillsSubjectsLanguages'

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

const requestFields = [
  { label: 'Full Name', field: 'fullName' },
  { label: 'Date of Birth', field: 'dateOfBirth' },
  { label: 'Gender', field: 'gender' },
]

function StudentProfile() {
  const [activeSection, setActiveSection] = useState('Basic Details')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  // Basic Details state
  const emptyBasicDetails = {
    fullName: '',
    dateOfBirth: '',
    gender: '',
    college: '',
  }

  const [basicDetails, setBasicDetails] = useState(emptyBasicDetails)
  const [savedBasicDetails, setSavedBasicDetails] = useState(emptyBasicDetails)
  const [editingBasicDetails, setEditingBasicDetails] = useState(true)
  const [basicDetailsError, setBasicDetailsError] = useState('')
  const [basicDetailsSuccess, setBasicDetailsSuccess] = useState('')

  // Contact Details state
  const emptyContact = {
    phone: '',
    personalEmail: '',
  }

  const [contact, setContact] = useState(emptyContact)
  const [savedContact, setSavedContact] = useState(emptyContact)
  const [editingContact, setEditingContact] = useState(false)
  const [contactError, setContactError] = useState('')
  const [contactSuccess, setContactSuccess] = useState('')

  // Change Requests state
  const [requestMenuOpen, setRequestMenuOpen] = useState(false)
  const [selectedRequestField, setSelectedRequestField] = useState('')
  const [requestedValue, setRequestedValue] = useState('')
  const [requestReason, setRequestReason] = useState('')
  const [requestError, setRequestError] = useState('')
  const [changeRequests, setChangeRequests] = useState([])

  // Backend profile loading state
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileLoadError, setProfileLoadError] = useState('')

  // Fetch the authenticated student's profile when this page loads.
  useEffect(() => {
    let isMounted = true

    const fetchStudentProfile = async () => {
      try {
        setProfileLoading(true)
        setProfileLoadError('')

        const response = await api.get('/students/me')
        const profile = response?.data

        if (!profile) {
          throw new Error('The backend returned an empty student profile.')
        }

        if (!isMounted) return

        const loadedBasicDetails = {
          fullName: profile.name || '',
          dateOfBirth: profile.dateOfBirth
            ? String(profile.dateOfBirth).slice(0, 10)
            : '',
          gender: profile.gender
            ? profile.gender.charAt(0).toUpperCase() +
              profile.gender.slice(1).toLowerCase()
            : '',
          college: profile.college?.name || '',
        }

        const loadedContact = {
          phone: profile.phoneNumber
            ? profile.phoneNumber.replace(/^\+91/, '')
            : '',
          personalEmail: profile.personalEmail || '',
        }

        setBasicDetails(loadedBasicDetails)
        setSavedBasicDetails(loadedBasicDetails)
        setEditingBasicDetails(false)
        setContact(loadedContact)
        setSavedContact(loadedContact)
      } catch (error) {
        if (isMounted) {
          setProfileLoadError(error.message || 'Unable to load student profile.')
        }
      } finally {
        if (isMounted) {
          setProfileLoading(false)
        }
      }
    }

    fetchStudentProfile()

    return () => {
      isMounted = false
    }
  }, [])

  // Basic Details handlers
  const handleBasicDetailsChange = (e) => {
    const { name, value } = e.target

    setBasicDetails((previous) => ({
      ...previous,
      [name]: value,
    }))
  }

  const handleBasicDetailsSave = (e) => {
    e.preventDefault()

    const updatedDetails = {
      fullName: basicDetails.fullName.trim(),
      dateOfBirth: basicDetails.dateOfBirth,
      gender: basicDetails.gender,
      college: basicDetails.college.trim(),
    }

    if (
      !updatedDetails.fullName ||
      !updatedDetails.dateOfBirth ||
      !updatedDetails.gender ||
      !updatedDetails.college
    ) {
      setBasicDetailsError('Please fill in all required fields.')
      return
    }

    const selectedDate = new Date(
      `${updatedDetails.dateOfBirth}T00:00:00`,
    )

    if (
      Number.isNaN(selectedDate.getTime()) ||
      selectedDate > new Date()
    ) {
      setBasicDetailsError('Please enter a valid date of birth.')
      return
    }

    setBasicDetails(updatedDetails)
    setSavedBasicDetails(updatedDetails)
    setBasicDetailsError('')
    setBasicDetailsSuccess('Basic details updated successfully!')
    setEditingBasicDetails(false)
  }

  const handleBasicDetailsCancel = () => {
    setBasicDetails(savedBasicDetails)
    setBasicDetailsError('')
    setBasicDetailsSuccess('')
    setEditingBasicDetails(false)
  }

  const openBasicDetailsEditor = () => {
    setBasicDetails(savedBasicDetails)
    setBasicDetailsError('')
    setBasicDetailsSuccess('')
    setEditingBasicDetails(true)
  }

  // Contact Details handlers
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

    const updatedContact = { phone, personalEmail }

    setContact(updatedContact)
    setSavedContact(updatedContact)
    setContactError('')
    setContactSuccess('Contact details updated successfully.')
    setEditingContact(false)
  }

  const handleContactCancel = () => {
    setContact(savedContact)
    setContactError('')
    setContactSuccess('')
    setEditingContact(false)
  }

  const openContactEditor = () => {
    setContact(savedContact)
    setContactError('')
    setContactSuccess('')
    setEditingContact(true)
  }

  // Change Request handlers
  const getCurrentFieldValue = (field) => {
    return savedBasicDetails[field] || ''
  }

  const openChangeRequest = (field) => {
    const pendingRequest = changeRequests.some(
      (request) =>
        request.field === field && request.status === 'Pending',
    )

    setRequestMenuOpen(false)
    setRequestError('')

    if (pendingRequest) {
      const fieldLabel = requestFields.find(
        (item) => item.field === field,
      )?.label

      setRequestError(
        `You already have a pending request for ${fieldLabel}.`,
      )
      return
    }

    setSelectedRequestField(field)
    setRequestedValue('')
    setRequestReason('')
  }

  const closeChangeRequest = () => {
    setSelectedRequestField('')
    setRequestedValue('')
    setRequestReason('')
    setRequestError('')
  }

  const handleChangeRequestSubmit = (e) => {
    e.preventDefault()

    const newValue = requestedValue.trim()
    const reason = requestReason.trim()
    const currentValue = getCurrentFieldValue(selectedRequestField)

    if (!newValue) {
      setRequestError('Please enter the requested value.')
      return
    }

    if (!reason) {
      setRequestError('Please provide a reason for this change.')
      return
    }

    if (newValue === currentValue) {
      setRequestError(
        'The requested value is the same as the current value.',
      )
      return
    }

    if (selectedRequestField === 'dateOfBirth') {
      const date = new Date(`${newValue}T00:00:00`)

      if (Number.isNaN(date.getTime()) || date > new Date()) {
        setRequestError('Please enter a valid date of birth.')
        return
      }
    }

    const newRequest = {
      id: `${Date.now()}-${Math.random()}`,
      field: selectedRequestField,
      currentValue,
      requestedValue: newValue,
      reason,
      status: 'Pending',
      submittedAt: new Date().toLocaleDateString(),
    }

    setChangeRequests((previous) => [
      newRequest,
      ...previous,
    ])

    closeChangeRequest()
  }

  // Profile navigation
  const handleSectionChange = (section) => {
    setActiveSection(section)
    setMobileMenuOpen(false)
    setBasicDetailsSuccess('')
    setContactSuccess('')
    setRequestMenuOpen(false)
    closeChangeRequest()
  }

  const selectedFieldLabel =
    requestFields.find(
      (item) => item.field === selectedRequestField,
    )?.label || ''

  return (
    <div className="min-h-screen bg-white text-slate-800">
      {/* Header */}
      <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="text-3xl font-bold text-indigo-600">
            ≋
          </span>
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
        {/* Main Navigation */}
        <aside className="hidden w-24 shrink-0 border-r border-slate-200 bg-white md:flex md:flex-col md:items-center">
          <nav className="w-full flex-1 py-4">
            {mainNavigation.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  if (item.label === 'My Profile') {
                    handleSectionChange('Basic Details')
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
                {/* Profile Sidebar */}
        <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white md:block">
          <div className="border-b border-slate-100 px-4 py-8 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-slate-100 text-3xl">
              👤
            </div>

            <h2 className="mt-5 font-semibold text-slate-900">
              {savedBasicDetails.fullName || 'Student Name'}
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
                onClick={() => handleSectionChange(section)}
                className={`w-full rounded-md px-3 py-2.5 text-left text-sm transition ${
                  activeSection === section
                    ? 'bg-indigo-50 font-medium text-indigo-700'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {section}
              </button>
            ))}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-12 xl:px-16">
          {/* Mobile Navigation */}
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
                    onClick={() => handleSectionChange(section)}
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

          {/* Active Section */}
          <section>
            {activeSection !== 'Education Details' &&
              activeSection !== 'Internship & Work Ex' && (
                <h2 className="text-xl font-semibold text-slate-900">
                  {activeSection}
                </h2>
              )}

            {profileLoading && (
              <p className="mt-4 text-sm text-indigo-600" role="status">
                Loading student profile...
              </p>
            )}

            {profileLoadError && (
              <p
                className="mt-4 rounded-md bg-red-50 px-4 py-3 text-sm text-red-600"
                role="alert"
              >
                Failed to load profile: {profileLoadError}
              </p>
            )}
            {/* BASIC DETAILS */}
            {activeSection === 'Basic Details' ? (
              <>
                <div className="mt-7 border-b border-slate-200 pb-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-lg font-semibold">About</h3>
                    <span className="text-emerald-600">●</span>
                    <span className="text-slate-400">❄</span>
                  </div>
                </div>

                <section className="py-5">
                  {basicDetailsSuccess && (
                    <p className="mb-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                      {basicDetailsSuccess}
                    </p>
                  )}

                  {editingBasicDetails ? (
                    <form
                      onSubmit={handleBasicDetailsSave}
                      className="max-w-xl space-y-5"
                    >
                      <div>
                        <label htmlFor="fullName" className="mb-2 block text-sm font-medium">
                          Full Name *
                        </label>
                        <input
                          id="fullName"
                          name="fullName"
                          type="text"
                          value={basicDetails.fullName}
                          onChange={handleBasicDetailsChange}
                          placeholder="Enter your full name"
                          required
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label htmlFor="dateOfBirth" className="mb-2 block text-sm font-medium">
                          Date of Birth *
                        </label>
                        <input
                          id="dateOfBirth"
                          name="dateOfBirth"
                          type="date"
                          value={basicDetails.dateOfBirth}
                          onChange={handleBasicDetailsChange}
                          max={new Date().toISOString().split('T')[0]}
                          required
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label htmlFor="gender" className="mb-2 block text-sm font-medium">
                          Gender *
                        </label>
                        <select
                          id="gender"
                          name="gender"
                          value={basicDetails.gender}
                          onChange={handleBasicDetailsChange}
                          required
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                        >
                          <option value="">Select Gender</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                          <option value="Prefer not to say">Prefer not to say</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="college" className="mb-2 block text-sm font-medium">
                          Current / Latest College *
                        </label>
                        <input
                          id="college"
                          name="college"
                          type="text"
                          value={basicDetails.college}
                          onChange={handleBasicDetailsChange}
                          placeholder="Enter your college name"
                          required
                          className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                        />
                      </div>

                      {basicDetailsError && (
                        <p className="text-sm text-red-600">
                          {basicDetailsError}
                        </p>
                      )}

                      <div className="flex flex-wrap gap-3">
                        <button
                          type="submit"
                          className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                        >
                          Save Changes
                        </button>

                        <button
                          type="button"
                          onClick={handleBasicDetailsCancel}
                          className="rounded-lg border border-slate-300 px-5 py-2 text-sm hover:bg-slate-50"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-5 text-sm">
                      <div>
                        <p className="text-slate-500">Full Name</p>
                        <p className="mt-1 font-medium">{savedBasicDetails.fullName}</p>
                      </div>

                      <div>
                        <p className="text-slate-500">Date of Birth</p>
                        <p className="mt-1 font-medium">{savedBasicDetails.dateOfBirth}</p>
                      </div>

                      <div>
                        <p className="text-slate-500">Gender</p>
                        <p className="mt-1 font-medium">{savedBasicDetails.gender}</p>
                      </div>

                      <div>
                        <p className="text-slate-500">Current / Latest College</p>
                        <p className="mt-1 font-medium">{savedBasicDetails.college}</p>
                      </div>

                      <button
                        type="button"
                        onClick={openBasicDetailsEditor}
                        className="rounded-lg border border-slate-300 px-5 py-2 text-sm text-indigo-700 hover:bg-indigo-50"
                      >
                        Edit Details
                      </button>
                    </div>
                  )}
                </section>

                {/* CHANGE REQUESTS */}
                <section className="mt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <h2 className="text-lg font-semibold">Change requests</h2>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setRequestMenuOpen((previous) => !previous)
                          setRequestError('')
                        }}
                        className="rounded-md border border-slate-200 px-4 py-2 text-sm hover:bg-slate-50"
                        aria-expanded={requestMenuOpen}
                      >
                        + New request
                      </button>

                      {requestMenuOpen && (
                        <div className="absolute right-0 z-20 mt-2 w-44 rounded-lg border border-slate-200 bg-white py-2 shadow-lg">
                          {requestFields.map((item) => (
                            <button
                              key={item.field}
                              type="button"
                              onClick={() => openChangeRequest(item.field)}
                              className="block w-full px-4 py-2 text-left text-sm hover:bg-indigo-50"
                            >
                              {item.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {requestError && !selectedRequestField && (
                    <p className="mt-3 text-sm text-red-600">{requestError}</p>
                  )}

                  {changeRequests.length === 0 ? (
                    <div className="space-y-3 py-5 text-sm text-slate-500">
                      <p>
                        Your profile is locked. To change a locked detail,
                        send a request. Your placement cell or support team
                        can review it.
                      </p>
                      <p>You have not sent any change requests.</p>
                    </div>
                  ) : (
                    <div className="space-y-4 py-5">
                      {changeRequests.map((request) => (
                        <div
                          key={request.id}
                          className="rounded-lg border border-slate-200 p-4"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <h3 className="font-semibold text-slate-800">
                              {requestFields.find(
                                (item) => item.field === request.field,
                              )?.label}
                            </h3>

                            <span className={`rounded-full px-3 py-1 text-xs font-medium ${
                              request.status === 'Pending'
                                ? 'bg-amber-50 text-amber-700'
                                : request.status === 'Approved'
                                  ? 'bg-emerald-50 text-emerald-700'
                                  : 'bg-red-50 text-red-700'
                            }`}>
                              {request.status}
                            </span>
                          </div>

                          <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                            <div>
                              <p className="text-slate-500">Current Value</p>
                              <p className="mt-1 font-medium text-slate-800">
                                {request.currentValue || 'Not provided'}
                              </p>
                            </div>

                            <div>
                              <p className="text-slate-500">Requested Value</p>
                              <p className="mt-1 font-medium text-slate-800">
                                {request.requestedValue}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3 text-sm">
                            <p className="text-slate-500">Reason</p>
                            <p className="mt-1 text-slate-700">{request.reason}</p>
                          </div>

                          <p className="mt-3 text-xs text-slate-400">
                            Submitted on: {request.submittedAt}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
                                {/* CONTACT DETAILS */}
                <section className="mt-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
                    <h2 className="text-lg font-semibold">Contact Details</h2>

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

                  {contactSuccess && (
                    <p className="mt-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                      {contactSuccess}
                    </p>
                  )}

                  {editingContact ? (
                    <form
                      onSubmit={handleContactSave}
                      className="max-w-xl space-y-5 py-5"
                    >
                      <div>
                        <label htmlFor="phone" className="mb-2 block text-sm font-medium">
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

                      <div>
                        <label htmlFor="personalEmail" className="mb-2 block text-sm font-medium">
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

                      {contactError && (
                        <p className="text-sm text-red-600">{contactError}</p>
                      )}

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
                        <p className="mt-1 font-medium">
                          {savedContact.phone
                            ? `+91 ${savedContact.phone}`
                            : '+91 XXXXX XXXXX'}
                        </p>
                      </div>

                      <div>
                        <p className="text-slate-500">Primary Email Address</p>
                        <p className="mt-1 font-medium">
                          student@college.edu
                          <span className="ml-2 text-emerald-600">●</span>
                        </p>
                      </div>

                      <div>
                        <p className="text-slate-500">Personal Email Address</p>
                        <p className="mt-1 font-medium">
                          {savedContact.personalEmail || 'Not provided'}
                        </p>
                      </div>
                    </div>
                  )}
                </section>
              </>
            ) : activeSection === 'Education Details' ? (
              <EducationDetails />
            ) : activeSection === 'Internship & Work Ex' ? (
              <InternshipWorkExperience />
            ) : activeSection === 'Skills, Subjects & Languages' ? (
              <SkillsSubjectsLanguages />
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

      {/* CHANGE REQUEST MODAL */}
      {selectedRequestField && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeChangeRequest()
            }
          }}
        >
          <div
            className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-request-title"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2
                id="change-request-title"
                className="text-lg font-semibold text-slate-900"
              >
                Request {selectedFieldLabel} Change
              </h2>

              <button
                type="button"
                onClick={closeChangeRequest}
                className="text-xl text-slate-500 hover:text-slate-800"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form
              onSubmit={handleChangeRequestSubmit}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="currentRequestValue"
                  className="mb-2 block text-sm font-medium"
                >
                  Current Value
                </label>

                <input
                  id="currentRequestValue"
                  type="text"
                  value={
                    getCurrentFieldValue(selectedRequestField) ||
                    'Not provided'
                  }
                  disabled
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-500"
                />
              </div>

              <div>
                <label
                  htmlFor="requestedValue"
                  className="mb-2 block text-sm font-medium"
                >
                  Requested New Value *
                </label>

                {selectedRequestField === 'gender' ? (
                  <select
                    id="requestedValue"
                    value={requestedValue}
                    onChange={(e) => setRequestedValue(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                  >
                    <option value="">Select Gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                    <option value="Prefer not to say">
                      Prefer not to say
                    </option>
                  </select>
                ) : (
                  <input
                    id="requestedValue"
                    type={
                      selectedRequestField === 'dateOfBirth'
                        ? 'date'
                        : 'text'
                    }
                    value={requestedValue}
                    onChange={(e) => setRequestedValue(e.target.value)}
                    max={
                      selectedRequestField === 'dateOfBirth'
                        ? new Date().toISOString().split('T')[0]
                        : undefined
                    }
                    placeholder="Enter requested value"
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                  />
                )}
              </div>

              <div>
                <label
                  htmlFor="requestReason"
                  className="mb-2 block text-sm font-medium"
                >
                  Reason for Change *
                </label>

                <textarea
                  id="requestReason"
                  value={requestReason}
                  onChange={(e) => setRequestReason(e.target.value)}
                  rows={3}
                  required
                  placeholder="Explain why you want to change this detail"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500"
                />
              </div>

              {requestError && (
                <p className="text-sm text-red-600">{requestError}</p>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeChangeRequest}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default StudentProfile