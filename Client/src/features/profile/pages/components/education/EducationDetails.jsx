
import CurrentCourse from './CurrentCourse'
import SemesterDetails from './SemesterDetails'
import MarksheetUpload from './MarksheetUpload'
import PreviousEducation from './PreviousEducation'
import EducationGaps from './EducationGaps'

function EducationDetails() {
  return (
    <div className="space-y-6">

      {/* Page Header */}
      <div>
        <h2 className="text-2xl font-bold text-slate-800">
          Education Details
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          Manage your academic information and educational qualifications.
        </p>
      </div>

      {/* Current Course */}
      <CurrentCourse />

      {/* Semester Details */}
      <SemesterDetails />

      {/* Marksheet Upload */}
      <MarksheetUpload />

      {/* Previous Education */}
      <PreviousEducation />

      {/* Education Gaps */}
      <EducationGaps />

    </div>
  )
}

export default EducationDetails
