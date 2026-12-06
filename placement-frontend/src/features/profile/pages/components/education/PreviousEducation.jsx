
import { useEffect, useState } from 'react'
import api from '../../../../../services/studentApi'

const initialEducation = [
  {
    id: 'class12',
    backendId: null,
    level: 'CLASS XII',
    program: '12th',
    institution: '',
    board: '',
    branch: '',
    educationType: 'Full Time',
    passingYear: '',
    marksObtained: '',
    totalMarks: '',
  },
  {
    id: 'class10',
    backendId: null,
    level: 'CLASS X',
    program: '10th',
    institution: '',
    board: '',
    branch: 'Not Applicable',
    educationType: 'Full Time',
    passingYear: '',
    marksObtained: '',
    totalMarks: '',
  },
]

function PreviousEducation() {
  const [education, setEducation] = useState(initialEducation)
  const [editingId, setEditingId] = useState(null)
  const [editSnapshot, setEditSnapshot] = useState(null)

  const [documents, setDocuments] = useState({
    class10: [],
    class12: [],
  })

  const [errors, setErrors] = useState({})
  const [previewDocument, setPreviewDocument] = useState(null)

  const loadDocumentsForEducation = async (educationId, educationKey) => {
    try {
      const response = await api.documents.byEducation(educationId)
      const records = Array.isArray(response?.data)
        ? response.data
        : []

      const mappedDocuments = records.map((doc) => ({
        id: doc.id,
        name: doc.fileName || doc.file_name || 'Marksheet',
        size: doc.fileSize ?? doc.file_size ?? doc.sizeBytes ?? 0,
        type: doc.mimeType || doc.mime_type || '',
        url: doc.fileUrl || doc.file_url || '',
      }))

      setDocuments((previous) => ({
        ...previous,
        [educationKey]: mappedDocuments,
      }))
    } catch (error) {
      console.error('Failed to load marksheet documents:', error)
    }
  }

  const closePreview = () => {
    if (previewDocument?.objectUrl) {
      URL.revokeObjectURL(previewDocument.objectUrl)
    }

    setPreviewDocument(null)
  }

  // Close preview using Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setPreviewDocument((current) => {
          if (current?.objectUrl) {
            URL.revokeObjectURL(current.objectUrl)
          }
          return null
        })
      }
    }

    window.addEventListener('keydown', handleKeyDown)

    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  // Load previous education and saved marksheets
  useEffect(() => {
    let isMounted = true

    const loadPreviousEducation = async () => {
      try {
        const response = await api.students.myEducation()
        const data = response?.data

        const records = Array.isArray(data)
          ? data
          : Array.isArray(data?.education)
            ? data.education
            : Array.isArray(data?.records)
              ? data.records
              : []

        if (!isMounted) return

        const updatedEducation = initialEducation.map((item) => {
          const record = records.find((entry) =>
            item.id === 'class12'
              ? entry.type === 'CLASS_12'
              : entry.type === 'CLASS_10'
          )

          if (!record) return item

          return {
            ...item,
            backendId: record.id,
            institution: record.institutionName || '',
            board: record.boardOrUniversity || '',
            program:
              record.degree ||
              record.degreeOrProgram ||
              item.program,
            branch: record.branch || item.branch,
            educationType:
              record.educationMode ||
              record.studyMode ||
              'Full Time',
            passingYear: record.endYear
              ? String(record.endYear)
              : '',
            marksObtained:
              record.marksObtained != null
                ? String(record.marksObtained)
                : '',
            totalMarks:
              record.maximumMarks != null
                ? String(record.maximumMarks)
                : record.maxMarks != null
                  ? String(record.maxMarks)
                  : '',
          }
        })

        setEducation(updatedEducation)

        for (const item of updatedEducation) {
          if (item.backendId && isMounted) {
            await loadDocumentsForEducation(
              item.backendId,
              item.id
            )
          }
        }
      } catch (error) {
        console.error('Failed to load previous education:', error)
      }
    }

    loadPreviousEducation()

    return () => {
      isMounted = false
    }
  }, [])

  const getPercentage = (item) => {
    if (item.marksObtained === '' || item.totalMarks === '') {
      return ''
    }

    const obtained = Number(item.marksObtained)
    const total = Number(item.totalMarks)

    if (
      !Number.isFinite(obtained) ||
      !Number.isFinite(total) ||
      total <= 0 ||
      obtained < 0 ||
      obtained > total
    ) {
      return ''
    }

    return ((obtained / total) * 100).toFixed(2)
  }

  const handleChange = (id, field, value) => {
    setEducation((previous) =>
      previous.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      )
    )
  }

  const handleEdit = (item) => {
    setEditSnapshot({ ...item })
    setEditingId(item.id)
  }

  // Save Class XII / Class X details
  const handleSave = async (e, id) => {
    e.preventDefault()

    const item = education.find((entry) => entry.id === id)

    if (!item) return

    const percentage = getPercentage(item)

    if (
      (item.marksObtained !== '' || item.totalMarks !== '') &&
      percentage === ''
    ) {
      setErrors((previous) => ({
        ...previous,
        [id]: 'Please enter valid marks and total marks.',
      }))
      return
    }

    if (
      !item.institution.trim() ||
      !item.program.trim() ||
      !item.passingYear
    ) {
      setErrors((previous) => ({
        ...previous,
        [id]: 'Please fill in the required education details.',
      }))
      return
    }

    try {
      setErrors((previous) => ({
        ...previous,
        [id]: '',
      }))

      const payload = {
        educationType: id === 'class12' ? 'CLASS_12' : 'CLASS_10',
        institutionName: item.institution.trim(),
        boardOrUniversity: item.board.trim() || undefined,
        degreeOrProgram: item.program.trim(),
        branch: item.branch.trim() || undefined,
        studyMode: item.educationType,
        endYear: Number(item.passingYear),
        marksObtained:
          item.marksObtained === ''
            ? undefined
            : Number(item.marksObtained),
        maxMarks:
          item.totalMarks === ''
            ? undefined
            : Number(item.totalMarks),
        percentage:
          percentage === ''
            ? undefined
            : Number(percentage),
      }

      const response = item.backendId
        ? await api.education.update(item.backendId, payload)
        : await api.education.create(payload)

      const savedRecord =
        response?.data?.education ||
        response?.data

      const savedId = savedRecord?.id || item.backendId

      setEducation((previous) =>
        previous.map((entry) =>
          entry.id === id
            ? { ...entry, backendId: savedId }
            : entry
        )
      )

      setEditingId(null)
      setEditSnapshot(null)
    } catch (error) {
      console.error('Failed to save previous education:', error)

      setErrors((previous) => ({
        ...previous,
        [id]:
          error.message ||
          'Failed to save education details. Please try again.',
      }))
    }
  }

  const handleCancel = () => {
    if (editSnapshot) {
      setEducation((previous) =>
        previous.map((item) =>
          item.id === editingId ? editSnapshot : item
        )
      )
    }

    setEditingId(null)
    setEditSnapshot(null)
  }

  // Upload marksheets to backend
  const handleUpload = async (id, e) => {
    const files = Array.from(e.target.files || [])
    const item = education.find((entry) => entry.id === id)

    if (!item?.backendId) {
      setErrors((previous) => ({
        ...previous,
        [id]: 'Please save education details before uploading a marksheet.',
      }))
      e.target.value = ''
      return
    }

    const validTypes = [
      'application/pdf',
      'image/jpeg',
      'image/png',
    ]

    const messages = []

    for (const file of files) {
      if (!validTypes.includes(file.type)) {
        messages.push(
          `${file.name}: Only PDF, JPG and PNG are allowed.`
        )
        continue
      }

      if (file.size > 5 * 1024 * 1024) {
        messages.push(
          `${file.name}: File must be smaller than 5 MB.`
        )
        continue
      }

      try {
        await api.students.uploadEducationDocument(
          item.backendId,
          file,
          id === 'class12'
            ? 'CLASS_12_MARKSHEET'
            : 'CLASS_10_MARKSHEET'
        )
      } catch (error) {
        messages.push(
          `${file.name}: ${error.message || 'Upload failed.'}`
        )
      }
    }

    await loadDocumentsForEducation(item.backendId, id)

    setErrors((previous) => ({
      ...previous,
      [id]: messages.join(' '),
    }))

    e.target.value = ''
  }

  // Preview protected backend document
  const handlePreviewDocument = async (doc) => {
    try {
      const blob = await api.files.authenticatedFetch(doc.url)
      const objectUrl = URL.createObjectURL(blob)

      setPreviewDocument({
        ...doc,
        objectUrl,
        previewUrl: objectUrl,
        type: doc.type || blob.type,
      })
    } catch (error) {
      console.error('Failed to preview document:', error)

      setErrors((previous) => ({
        ...previous,
        [doc.educationKey]:
          error.message || 'Unable to preview this document.',
      }))
    }
  }

  // Download protected backend document
  const handleDownloadDocument = async (doc, educationKey) => {
    try {
      const blob = await api.files.authenticatedFetch(doc.url)
      const objectUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')

      link.href = objectUrl
      link.download = doc.name
      document.body.appendChild(link)
      link.click()
      link.remove()

      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (error) {
      console.error('Failed to download document:', error)

      setErrors((previous) => ({
        ...previous,
        [educationKey]:
          error.message || 'Unable to download this document.',
      }))
    }
  }

  // Delete marksheet from backend
  const handleDeleteDocument = async (educationId, documentId) => {
    const item = education.find((entry) => entry.id === educationId)

    if (!item?.backendId) return

    try {
      await api.documents.remove(documentId)

      if (previewDocument?.id === documentId) {
        closePreview()
      }

      setDocuments((previous) => ({
        ...previous,
        [educationId]: previous[educationId].filter(
          (doc) => doc.id !== documentId
        ),
      }))

      setErrors((previous) => ({
        ...previous,
        [educationId]: '',
      }))
    } catch (error) {
      console.error('Failed to delete marksheet:', error)

      setErrors((previous) => ({
        ...previous,
        [educationId]:
          error.message || 'Failed to delete the marksheet.',
      }))
    }
  }

  const formatSize = (bytes) =>
    `${(Number(bytes || 0) / 1024).toFixed(1)} KB`

  const fields = [
    { label: 'Institution', name: 'institution' },
    { label: 'Board / University', name: 'board' },
    { label: 'Program / Degree', name: 'program' },
    { label: 'Branch / Specialization', name: 'branch' },
    { label: 'Education Type', name: 'educationType' },
    { label: 'Year of Passing', name: 'passingYear' },
  ]

  return (
    <>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">

        {/* Section Heading */}
        <div className="mb-6 border-b border-slate-200 pb-4">
          <h3 className="text-lg font-semibold text-slate-800">
            Previous Education
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Your school and pre-university academic qualifications.
          </p>
        </div>

        {/* Class XII and Class X */}
        <div className="space-y-8">
          {education.map((item) => {
            const isEditing = editingId === item.id
            const percentage = getPercentage(item)

            return (
              <div
                key={item.id}
                className="border-b border-slate-200 pb-7 last:border-b-0 last:pb-0"
              >
                {/* Qualification Header */}
                <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center text-3xl">
                      🎓
                    </div>

                    <div>
                      <h4 className="text-lg font-semibold text-slate-800">
                        {item.level}
                      </h4>

                      <p className="mt-1 text-sm text-slate-500">
                        {item.passingYear || 'Passing year not provided'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-5">
                    <div>
                      <p className="text-xs text-slate-500">MARKS</p>

                      <p className="mt-1 text-xl font-semibold text-emerald-600">
                        {item.marksObtained !== '' && item.totalMarks !== ''
                          ? `${item.marksObtained}/${item.totalMarks}`
                          : '—'}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">PERCENTAGE</p>

                      <p className="mt-1 text-xl font-semibold text-emerald-600">
                        {percentage !== '' ? `${percentage}%` : '—'}
                      </p>
                    </div>

                    {!isEditing && (
                      <button
                        type="button"
                        onClick={() => handleEdit(item)}
                        className="rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-50"
                      >
                        ✎ Edit Info
                      </button>
                    )}
                  </div>
                </div>

                {/* Qualification Information */}
                <form
                  onSubmit={(e) => handleSave(e, item.id)}
                  className="mt-5 border-t border-slate-200 pt-5"
                >
                  <div className="space-y-4">
                    {fields.map((field) => (
                      <div
                        key={field.name}
                        className="grid grid-cols-1 gap-1 sm:grid-cols-[190px_1fr] sm:gap-5"
                      >
                        <label className="text-sm text-slate-500">
                          {field.label}
                        </label>

                        {isEditing ? (
                          field.name === 'educationType' ? (
                            <select
                              value={item[field.name]}
                              onChange={(e) =>
                                handleChange(item.id, field.name, e.target.value)
                              }
                              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500"
                            >
                              <option value="Full Time">Full Time</option>
                              <option value="Part Time">Part Time</option>
                              <option value="Distance Education">
                                Distance Education
                              </option>
                            </select>
                          ) : (
                            <input
                              type={field.name === 'passingYear' ? 'number' : 'text'}
                              min={field.name === 'passingYear' ? '1990' : undefined}
                              max={field.name === 'passingYear' ? '2035' : undefined}
                              value={item[field.name]}
                              onChange={(e) =>
                                handleChange(item.id, field.name, e.target.value)
                              }
                              placeholder={`Enter ${field.label.toLowerCase()}`}
                              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                              required={field.name !== 'branch'}
                            />
                          )
                        ) : (
                          <p className="text-sm font-medium text-slate-800">
                            {item[field.name] || '—'}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Marks Inputs */}
                  {isEditing && (
                    <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-sm text-slate-500">
                          Marks Obtained
                        </label>

                        <input
                          type="number"
                          min="0"
                          max={item.totalMarks || undefined}
                          value={item.marksObtained}
                          onChange={(e) =>
                            handleChange(item.id, 'marksObtained', e.target.value)
                          }
                          placeholder="Enter marks"
                          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-sm text-slate-500">
                          Total Marks
                        </label>

                        <input
                          type="number"
                          min="1"
                          value={item.totalMarks}
                          onChange={(e) =>
                            handleChange(item.id, 'totalMarks', e.target.value)
                          }
                          placeholder="Enter total marks"
                          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block text-sm text-slate-500">
                          Calculated Percentage
                        </label>

                        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-emerald-600">
                          {percentage !== '' ? `${percentage}%` : 'Enter valid marks'}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Edit Actions */}
                  {isEditing && (
                    <div className="mt-5 flex flex-wrap gap-3 border-t border-slate-200 pt-5">
                      <button
                        type="submit"
                        disabled={
                          (item.marksObtained !== '' || item.totalMarks !== '') &&
                          percentage === ''
                        }
                        className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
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

                {/* Marksheet Documents */}
                <div className="mt-6">
                  <h5 className="text-sm font-semibold text-slate-700">
                    MARKSHEET
                  </h5>

                  <div className="mt-3 space-y-3">
                    {documents[item.id].length === 0 ? (
                      <p className="text-sm text-slate-500">
                        No marksheet uploaded yet.
                      </p>
                    ) : (
                      documents[item.id].map((doc) => (
                        <div
                          key={doc.id}
                          className="flex max-w-xl flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="text-2xl">📄</span>

                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-800">
                                {doc.name}
                              </p>

                              <p className="mt-1 text-xs text-slate-500">
                                {formatSize(doc.size)}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-3 text-sm">
                            <button
                              type="button"
                              onClick={() =>
                                handlePreviewDocument({
                                  ...doc,
                                  educationKey: item.id,
                                })
                              }
                              className="font-medium text-indigo-700 hover:underline"
                            >
                              Preview
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleDownloadDocument(doc, item.id)
                              }
                              className="font-medium text-indigo-700 hover:underline"
                            >
                              Download
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                handleDeleteDocument(item.id, doc.id)
                              }
                              className="font-medium text-red-600 hover:underline"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Upload */}
                  <div className="mt-4">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 px-4 py-2 text-sm font-medium text-indigo-700 transition hover:bg-indigo-50">
                      <span>+</span>
                      Upload Marksheet

                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        multiple
                        onChange={(e) => handleUpload(item.id, e)}
                        className="hidden"
                      />
                    </label>

                    <p className="mt-2 text-xs text-slate-500">
                      PDF, JPG or PNG · Maximum 5 MB per file
                    </p>
                  </div>

                  {errors[item.id] && (
                    <p className="mt-3 text-sm text-red-600">
                      {errors[item.id]}
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* Marksheet Preview Modal */}
      {previewDocument && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          onClick={closePreview}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-800">
                  Marksheet Preview
                </h3>

                <p className="truncate text-xs text-slate-500">
                  {previewDocument.name}
                </p>
              </div>

              <button
                type="button"
                onClick={closePreview}
                aria-label="Close preview"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xl text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
              >
                ✕
              </button>
            </div>

            {/* Preview Content */}
            <div className="flex min-h-[300px] flex-1 items-center justify-center overflow-auto bg-slate-100 p-4">
              {previewDocument.type.startsWith('image/') ? (
                <img
                  src={previewDocument.previewUrl}
                  alt={previewDocument.name}
                  className="max-h-[70vh] max-w-full rounded-lg object-contain"
                />
              ) : (
                <iframe
                  src={previewDocument.previewUrl}
                  title={previewDocument.name}
                  className="h-[70vh] w-full rounded-lg bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

export default PreviousEducation
