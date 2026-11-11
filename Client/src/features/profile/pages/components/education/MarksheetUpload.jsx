
import { useEffect, useState } from 'react'

function MarksheetUpload() {
  const [marksheets, setMarksheets] = useState([])
  const [error, setError] = useState('')
  const [previewDocument, setPreviewDocument] = useState(null)

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setPreviewDocument(null)
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const handleUpload = (e) => {
    const files = Array.from(e.target.files || [])
    setError('')

    const validTypes = ['application/pdf', 'image/jpeg', 'image/png']

    const validFiles = files.filter((file) => {
      if (!validTypes.includes(file.type)) {
        setError('Only PDF, JPG and PNG files are allowed.')
        return false
      }

      if (file.size > 5 * 1024 * 1024) {
        setError('Each file must be smaller than 5 MB.')
        return false
      }

      return true
    })

    const newFiles = validFiles.map((file) => ({
      id: `${Date.now()}-${Math.random()}`,
      name: file.name,
      size: file.size,
      type: file.type,
      url: URL.createObjectURL(file),
      file,
    }))

    setMarksheets((previous) => [...previous, ...newFiles])
    e.target.value = ''
  }

  const handleDelete = (id) => {
    const selected = marksheets.find((item) => item.id === id)

    if (selected) {
      URL.revokeObjectURL(selected.url)
    }

    if (previewDocument?.id === id) {
      setPreviewDocument(null)
    }

    setMarksheets((previous) =>
      previous.filter((item) => item.id !== id)
    )
  }

  const formatSize = (bytes) => {
    return `${(bytes / 1024).toFixed(1)} KB`
  }

  return (
    <>
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="border-b border-slate-200 pb-4">
          <h3 className="text-lg font-semibold text-slate-800">
            Upload Marksheets
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            Upload your semester marksheets and academic documents.
          </p>
        </div>

        <div className="mt-5 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-indigo-400">
          <div className="text-3xl text-indigo-600">↑</div>

          <p className="mt-2 font-medium text-slate-700">
            Upload your marksheet
          </p>

          <p className="mt-1 text-xs text-slate-500">
            PDF, JPG or PNG · Maximum 5 MB per file
          </p>

          <label className="mt-4 inline-block cursor-pointer rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-700">
            Choose Files
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              multiple
              onChange={handleUpload}
              className="hidden"
            />
          </label>
        </div>

        {error && (
          <p className="mt-3 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">
            {error}
          </p>
        )}

        <div className="mt-6">
          <h4 className="mb-3 text-sm font-semibold text-slate-700">
            Uploaded Documents ({marksheets.length})
          </h4>

          {marksheets.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-4 py-5 text-center text-sm text-slate-500">
              No marksheets uploaded yet.
            </p>
          ) : (
            <div className="space-y-3">
              {marksheets.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-sm font-bold text-indigo-700">
                      {item.type === 'application/pdf' ? 'PDF' : 'IMG'}
                    </div>

                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">
                        {item.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatSize(item.size)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 text-sm">
                    <button
                      type="button"
                      onClick={() => setPreviewDocument(item)}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      Preview
                    </button>

                    <a
                      href={item.url}
                      download={item.name}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      Download
                    </a>

                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="font-medium text-red-600 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Preview Modal */}
      {previewDocument && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4"
          onClick={() => setPreviewDocument(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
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
                onClick={() => setPreviewDocument(null)}
                aria-label="Close preview"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 text-2xl text-slate-700 hover:bg-slate-100"
              >
                ×
              </button>
            </div>

            <div className="flex min-h-[300px] flex-1 items-center justify-center overflow-auto bg-slate-100 p-4">
              {previewDocument.type.startsWith('image/') ? (
                <img
                  src={previewDocument.url}
                  alt={previewDocument.name}
                  className="max-h-[70vh] max-w-full object-contain"
                />
              ) : (
                <iframe
                  src={previewDocument.url}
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

export default MarksheetUpload
