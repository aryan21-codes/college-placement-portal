
import { useState } from 'react'
import AddExperienceModal from './AddExperienceModal'
import ExperienceCard from './ExperienceCard'

function InternshipWorkExperience() {
  const [showModal, setShowModal] = useState(false)
  const [experiences, setExperiences] = useState([])

  const handleSaveExperience = (experience) => {
    setExperiences((previous) => [...previous, experience])
    setShowModal(false)
  }

  const handleDeleteExperience = (index) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this experience?',
    )

    if (confirmed) {
      setExperiences((previous) =>
        previous.filter((_, i) => i !== index),
      )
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
          onClick={() => setShowModal(true)}
          className="rounded-md bg-blue-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
        >
          + Add New
        </button>
      </div>

      {experiences.length === 0 ? (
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
            onClick={() => setShowModal(true)}
            className="mt-5 font-medium text-blue-600 hover:text-blue-800"
          >
            + Add your first experience
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {experiences.map((experience, index) => (
            <ExperienceCard
              key={index}
              experience={experience}
              onEdit={() => alert('Edit feature will be added next.')}
              onDelete={() => handleDeleteExperience(index)}
            />
          ))}
        </div>
      )}

      {showModal && (
        <AddExperienceModal
          onClose={() => setShowModal(false)}
          onSave={handleSaveExperience}
        />
      )}
    </div>
  )
}

export default InternshipWorkExperience
