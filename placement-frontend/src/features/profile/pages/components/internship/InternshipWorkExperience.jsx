import { useCallback, useEffect, useState } from 'react'
import api from '../../../../../services/studentApi'
import AddExperienceModal from './AddExperienceModal'
import ExperienceCard from './ExperienceCard'

function normalizeExperience(record) {
  if (!record || typeof record !== 'object') {
    return null
  }

  const isCurrent = Boolean(
    record.isCurrent ?? record.is_current ?? record.currentlyWorking,
  )

  const rawStartDate = record.startDate ?? record.start_date ?? ''
  const rawEndDate = record.endDate ?? record.end_date ?? ''

  return {
    id: record.id,
    companyName: record.companyName ?? record.company_name ?? '',
    companySector: record.companySector ?? record.company_sector ?? '',
    jobTitle: record.jobTitle ?? record.job_title ?? '',
    jobLocation: record.jobLocation ?? record.job_location ?? '',
    positionType: record.positionType ?? record.position_type ?? '',
    jobFunction: record.jobFunction ?? record.job_function ?? '',
    tags: Array.isArray(record.tags)
      ? record.tags
      : typeof record.tags === 'string'
        ? record.tags
            .split(',')
            .map((tag) => tag.trim())
            .filter(Boolean)
        : [],
    salaryRange:
      record.salaryStipendRange ??
      record.salary_stipend_range ??
      record.salaryRange ??
      '',
    startDate: rawStartDate ? String(rawStartDate).slice(0, 10) : '',
    endDate:
      isCurrent || !rawEndDate ? '' : String(rawEndDate).slice(0, 10),
    currentlyWorking: isCurrent,
    description: record.description ?? '',
  }
}

function formatApiError(err, fallbackMessage) {
  if (Array.isArray(err?.details) && err.details.length > 0) {
    const detailMessages = err.details
      .map((item) => item?.message)
      .filter(Boolean)

    if (detailMessages.length > 0) {
      return detailMessages.join(' ')
    }
  }

  return err?.message || fallbackMessage
}

function InternshipWorkExperience() {
  const [showModal, setShowModal] = useState(false)
  const [editingExperience, setEditingExperience] = useState(null)
  const [experiences, setExperiences] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')
  const [deletingId, setDeletingId] = useState(null)

  const fetchExperiences = useCallback(async () => {
    const response = await api.workExperience.list()
    const records = Array.isArray(response?.data)
      ? response.data
      : Array.isArray(response)
        ? response
        : []

    return records.map(normalizeExperience).filter(Boolean)
  }, [])

  useEffect(() => {
    let isMounted = true

    const loadInitialExperiences = async () => {
      try {
        const mapped = await fetchExperiences()
        if (!isMounted) return
        setExperiences(mapped)
        setLoadError('')
      } catch (err) {
        if (!isMounted) return
        setLoadError(
          formatApiError(err, 'Failed to load internship and work experiences.'),
        )
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    loadInitialExperiences()

    return () => {
      isMounted = false
    }
  }, [fetchExperiences])

  const handleRetryLoad = async () => {
    setLoading(true)
    setLoadError('')
    try {
      const mapped = await fetchExperiences()
      setExperiences(mapped)
    } catch (err) {
      setLoadError(
        formatApiError(err, 'Failed to load internship and work experiences.'),
      )
    } finally {
      setLoading(false)
    }
  }

  const openCreateModal = () => {
    setEditingExperience(null)
    setActionError('')
    setActionSuccess('')
    setShowModal(true)
  }

  const openEditModal = (experience) => {
    setEditingExperience(experience)
    setActionError('')
    setActionSuccess('')
    setShowModal(true)
  }

  const closeModal = () => {
    setShowModal(false)
    setEditingExperience(null)
  }

  const handleSaveExperience = async (payload) => {
    setActionError('')
    setActionSuccess('')

    if (editingExperience?.id) {
      await api.workExperience.update(editingExperience.id, payload)
      const mapped = await fetchExperiences()
      setExperiences(mapped)
      setShowModal(false)
      setEditingExperience(null)
      setActionSuccess('Experience updated successfully.')
    } else {
      await api.workExperience.create(payload)
      const mapped = await fetchExperiences()
      setExperiences(mapped)
      setShowModal(false)
      setActionSuccess('Experience added successfully.')
    }
  }

  const handleDeleteExperience = async (experience) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this experience?',
    )

    if (!confirmed) return

    setDeletingId(experience.id)
    setActionError('')
    setActionSuccess('')

    try {
      await api.workExperience.remove(experience.id)
      const mapped = await fetchExperiences()
      setExperiences(mapped)
      setActionSuccess('Experience deleted successfully.')
    } catch (err) {
      setActionError(
        formatApiError(err, 'Failed to delete experience. Please try again.'),
      )
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <div className="rounded-lg bg-white p-6 shadow-sm">
      <div className="flex items-center justify-between border-b border-gray-200 pb-5">
        <div>
          <h2 className="text-xl font-semibold text-gray-800">
            Internship & Work Ex
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Add your internship and work experience details.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          + Add New
        </button>
      </div>

      {actionSuccess && (
        <div
          role="status"
          className="mt-4 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
        >
          {actionSuccess}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="flex min-h-64 flex-col items-center justify-center py-10 text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-3 text-sm text-gray-500">
            Loading internship and work experiences...
          </p>
        </div>
      ) : loadError ? (
        <div className="flex min-h-64 flex-col items-center justify-center py-10 text-center">
          <p className="text-sm text-red-600" role="alert">
            {loadError}
          </p>
          <button
            type="button"
            onClick={handleRetryLoad}
            className="mt-4 rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
          >
            Retry
          </button>
        </div>
      ) : experiences.length === 0 ? (
        <div className="flex min-h-64 flex-col items-center justify-center py-10 text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-blue-50 text-3xl">
            💼
          </div>

          <h3 className="text-lg font-medium text-gray-800">
            No Internship & Work Ex added yet
          </h3>

          <p className="mt-2 max-w-md text-sm text-gray-500">
            Add your internship or work experience to showcase your
            professional background.
          </p>

          <button
            type="button"
            onClick={openCreateModal}
            className="mt-5 font-medium text-blue-600 hover:text-blue-800"
          >
            + Add your first experience
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {experiences.map((experience) => (
            <ExperienceCard
              key={experience.id}
              experience={experience}
              deleting={deletingId === experience.id}
              onEdit={() => openEditModal(experience)}
              onDelete={() => handleDeleteExperience(experience)}
            />
          ))}
        </div>
      )}

      {showModal && (
        <AddExperienceModal
          key={editingExperience?.id || 'new'}
          experience={editingExperience}
          onClose={closeModal}
          onSave={handleSaveExperience}
        />
      )}
    </div>
  )
}

export default InternshipWorkExperience
