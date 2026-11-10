
function ExperienceCard({ experience, onEdit, onDelete }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-800">
            {experience.jobTitle}
          </h3>
          <p className="mt-1 font-medium text-gray-600">
            {experience.companyName}
          </p>
          <p className="mt-1 text-sm text-gray-500">
            {experience.jobLocation || 'Location not specified'}
          </p>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={onEdit}
            className="text-sm font-medium text-blue-600 hover:text-blue-800"
          >
            Edit
          </button>

          <button
            type="button"
            onClick={onDelete}
            className="text-sm font-medium text-red-600 hover:text-red-800"
          >
            Delete
          </button>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {[experience.positionType, experience.jobFunction, experience.companySector]
          .filter(Boolean)
          .map((tag) => (
            <span
              key={tag}
              className="rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-700"
            >
              {tag}
            </span>
          ))}
      </div>

      <p className="mt-4 text-sm text-gray-600">
        {experience.startDate} –{' '}
        {experience.currentlyWorking
          ? 'Present'
          : experience.endDate || 'Not specified'}
      </p>

      {experience.tags && (
        <p className="mt-2 text-sm text-gray-600">
          <strong>Skills:</strong> {experience.tags}
        </p>
      )}

      {experience.salaryRange && (
        <p className="mt-2 text-sm text-gray-600">
          <strong>Salary/Stipend:</strong> {experience.salaryRange}
        </p>
      )}

      {experience.description && (
        <p className="mt-3 whitespace-pre-wrap text-sm text-gray-600">
          {experience.description}
        </p>
      )}
    </div>
  )
}

export default ExperienceCard
