
import { useState } from 'react'

const semesters = [
  'Semester 1',
  'Semester 2',
  'Semester 3',
  'Semester 4',
  'Semester 5',
  'Semester 6',
  'Semester 7',
  'Semester 8',
]

const proficiencyLevels = [
  'Beginner',
  'Intermediate',
  'Advanced',
  'Expert',
]

const languageLevels = [
  'Basic',
  'Conversational',
  'Professional',
  'Native',
]

const initialForm = {
  name: '',
  proficiency: '',
  semester: '',
}

const modalConfig = {
  skill: {
    title: 'Add New Skills',
    label: 'Select a Skillset',
    placeholder: 'Start typing for suggestions...',
    secondLabel: 'Select Proficiency',
    secondOptions: proficiencyLevels,
  },
  language: {
    title: 'Add New Language',
    label: 'Add a Language',
    placeholder: 'Enter language name',
    secondLabel: 'Select Proficiency',
    secondOptions: languageLevels,
  },
  subject: {
    title: 'Add New Subject',
    label: 'Add a Subject',
    placeholder: 'Enter subject name',
    secondLabel: 'Associated With',
    secondOptions: semesters,
  },
}

function SkillsSubjectsLanguages() {
  const [skills, setSkills] = useState([])
  const [languages, setLanguages] = useState([])
  const [subjects, setSubjects] = useState([])

  const [activeModal, setActiveModal] = useState('')
  const [editingItem, setEditingItem] = useState(null)
  const [form, setForm] = useState(initialForm)
  const [error, setError] = useState('')

  const openModal = (type, item = null) => {
    setActiveModal(type)
    setEditingItem(item)

    setForm(
      item
        ? {
            name: item.name,
            proficiency: item.proficiency || '',
            semester: item.semester || '',
          }
        : { ...initialForm },
    )

    setError('')
  }

  const closeModal = () => {
    setActiveModal('')
    setEditingItem(null)
    setForm({ ...initialForm })
    setError('')
  }

  const handleSave = (e) => {
    e.preventDefault()

    const name = form.name.trim()

    if (!name) {
      setError('Please enter a name.')
      return
    }

    const secondValue =
      activeModal === 'subject'
        ? form.semester
        : form.proficiency

    if (!secondValue) {
      setError(
        activeModal === 'subject'
          ? 'Please select a semester.'
          : 'Please select proficiency.',
      )
      return
    }

    const collection =
      activeModal === 'skill'
        ? skills
        : activeModal === 'language'
          ? languages
          : subjects

    const duplicate = collection.some(
      (item) =>
        item.name.toLowerCase() === name.toLowerCase() &&
        item.id !== editingItem?.id,
    )

    if (duplicate) {
      setError('This entry has already been added.')
      return
    }

    const newItem = {
      id: editingItem?.id || crypto.randomUUID(),
      name,
      proficiency:
        activeModal === 'subject' ? '' : form.proficiency,
      semester:
        activeModal === 'subject' ? form.semester : '',
    }

    const updateCollection = (previous) =>
      editingItem
        ? previous.map((item) =>
            item.id === editingItem.id ? newItem : item,
          )
        : [...previous, newItem]

    if (activeModal === 'skill') {
      setSkills(updateCollection)
    } else if (activeModal === 'language') {
      setLanguages(updateCollection)
    } else {
      setSubjects(updateCollection)
    }

    closeModal()
  }

  const handleDelete = (type, id) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this entry?',
    )

    if (!confirmed) return

    if (type === 'skill') {
      setSkills((previous) =>
        previous.filter((item) => item.id !== id),
      )
    } else if (type === 'language') {
      setLanguages((previous) =>
        previous.filter((item) => item.id !== id),
      )
    } else {
      setSubjects((previous) =>
        previous.filter((item) => item.id !== id),
      )
    }
  }

  const renderSection = (title, type, items) => (
    <section className="mb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-semibold text-slate-900">
          {title}
        </h3>

        <button
          type="button"
          onClick={() => openModal(type)}
          className="rounded-md bg-indigo-700 px-5 py-2 text-sm font-medium text-white hover:bg-indigo-800"
        >
          + Add new
        </button>
      </div>

      {items.length === 0 ? (
        <p className="mt-4 text-sm text-slate-500">
          You have not added any {title} yet.
        </p>
      ) : (
        <div className="mt-5 space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"
            >
              <div>
                <p className="font-medium text-slate-800">
                  {item.name}
                </p>

                <p className="mt-1 text-sm text-slate-500">
                  {type === 'subject'
                    ? item.semester
                    : item.proficiency}
                </p>
              </div>

              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => openModal(type, item)}
                  className="text-sm font-medium text-indigo-700 hover:underline"
                >
                  Edit
                </button>

                <button
                  type="button"
                  onClick={() => handleDelete(type, item.id)}
                  className="text-sm font-medium text-red-600 hover:underline"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  )

  return (
    <div className="mt-7">
      {renderSection('Technical Skills', 'skill', skills)}

      {renderSection('Languages', 'language', languages)}

      {renderSection('Subjects', 'subject', subjects)}

      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal()
          }}
        >
          <div
            className="w-full max-w-4xl rounded-xl bg-white shadow-xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="skills-modal-title"
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-5">
              <h3
                id="skills-modal-title"
                className="text-lg font-semibold text-slate-900"
              >
                {editingItem
                  ? modalConfig[activeModal].title.replace(
                      'Add New',
                      'Edit',
                    )
                  : modalConfig[activeModal].title}
              </h3>

              <button
                type="button"
                onClick={closeModal}
                className="text-xl text-slate-500 hover:text-slate-800"
                aria-label="Close"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSave}>
              <div className="grid gap-6 px-6 py-6 md:grid-cols-2">
                <div>
                  <label
                    htmlFor="entryName"
                    className="mb-2 block text-sm font-medium text-slate-800"
                  >
                    {modalConfig[activeModal].label} *
                  </label>

                  <input
                    id="entryName"
                    type="text"
                    list={
                      activeModal === 'skill'
                        ? 'skill-suggestions'
                        : undefined
                    }
                    value={form.name}
                    onChange={(e) =>
                      setForm((previous) => ({
                        ...previous,
                        name: e.target.value,
                      }))
                    }
                    placeholder={modalConfig[activeModal].placeholder}
                    required
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 outline-none focus:border-indigo-600"
                  />

                  {activeModal === 'skill' && (
                    <datalist id="skill-suggestions">
                      {[
                        'C',
                        'C++',
                        'Java',
                        'Python',
                        'JavaScript',
                        'React',
                        'HTML',
                        'CSS',
                        'SQL',
                        'Machine Learning',
                        'Data Structures',
                        'Communication',
                        'Leadership',
                        'Problem Solving',
                      ].map((skill) => (
                        <option key={skill} value={skill} />
                      ))}
                    </datalist>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="entrySecondValue"
                    className="mb-2 block text-sm font-medium text-slate-800"
                  >
                    {modalConfig[activeModal].secondLabel} *
                  </label>

                  <select
                    id="entrySecondValue"
                    value={
                      activeModal === 'subject'
                        ? form.semester
                        : form.proficiency
                    }
                    onChange={(e) =>
                      setForm((previous) => ({
                        ...previous,
                        [activeModal === 'subject'
                          ? 'semester'
                          : 'proficiency']: e.target.value,
                      }))
                    }
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 outline-none focus:border-indigo-600"
                  >
                    <option value="">Select an option</option>

                    {(activeModal === 'subject'
                      ? semesters
                      : modalConfig[activeModal].secondOptions
                    ).map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {error && (
                <p className="px-6 pb-3 text-sm text-red-600">
                  {error}
                </p>
              )}

              <div className="flex justify-center border-t border-slate-100 px-6 py-5">
                <button
                  type="submit"
                  className="min-w-40 rounded-lg bg-indigo-700 px-8 py-3 text-sm font-semibold text-white hover:bg-indigo-800"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default SkillsSubjectsLanguages
