import { useEffect, useState } from 'react';
import { Link, useSearchParams, useParams } from 'react-router-dom';
import { FileSpreadsheet, FileText, ChevronRight } from 'lucide-react';
import { getCycleStudents } from '../services/api';
import HelpWidget from '../components/common/HelpWidget';
import './StudentPlacementReport.css';

function StudentPlacementReport() {
  const { cycleId = '2026-27' } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentTab = searchParams.get('tab') || 'all';

  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hoveredJobTitle, setHoveredJobTitle] = useState(null);

  useEffect(() => {
    setLoading(true);
    let filterQuery = '';
    if (currentTab === 'placed') filterQuery = 'placed';
    else if (currentTab === 'not_placed') filterQuery = 'not_placed';
    else if (currentTab === 'offers') filterQuery = 'offers';

    getCycleStudents(cycleId, { filter: filterQuery })
      .then((data) => {
        setReportData(data);
      })
      .catch((err) => {
        console.error(err);
        setError('Failed to load student placement report.');
      })
      .finally(() => setLoading(false));
  }, [cycleId, currentTab]);

  function getSectionTitle() {
    if (currentTab === 'placed') return 'List of Placed Students';
    if (currentTab === 'not_placed') return 'List of Not Placed Students';
    if (currentTab === 'offers') return 'List of Student Offers';
    return 'List of all Enrolled Students';
  }

  function handleDownloadExcel() {
    if (!reportData?.students) return;
    const headers = [
      'S.No.',
      'Superset Id',
      'Name',
      'Roll No',
      'Department',
      'Course',
      'Program',
      'Current Term',
      'Mobile',
      'Email ID',
      'Gender',
      'DOB',
      'Reservation Category',
      'Current Address',
      'Permanent Address',
      'Current Term Score',
      'Xth percentage',
      'Xth Board',
      'Year of passing 10th',
      'XIIth/Equivalent percentage',
      'XIIth/Equivalent Board',
      'Year of passing 12th/Equivalent',
      'Lateral Entry',
      'Backlogs',
      'College',
      'Applied At',
      'Current Stage',
      'Application Status',
      'Attached Resume',
      'Company',
      'Job Title',
      'Offered CTC',
      'Location'
    ];
    const rows = reportData.students.map((s, idx) => [
      idx + 1,
      `"${s.supersetId || '-'}"`,
      `"${s.name}"`,
      `"${s.rollNumber}"`,
      `"${s.department || '-'}"`,
      `"${s.course || '-'}"`,
      `"${s.program || '-'}"`,
      s.currentTerm || 7,
      `"${s.mobile || '-'}"`,
      `"${s.email || '-'}"`,
      `"${s.gender || '-'}"`,
      `"${s.dateOfBirth ? new Date(s.dateOfBirth).toLocaleDateString('en-GB') : '-'}"`,
      `"${s.category || '-'}"`,
      `"${s.currentAddress || '-'}"`,
      `"${s.permanentAddress || '-'}"`,
      s.cgpa || '-',
      s.tenthPercentage || '-',
      `"${s.tenthBoard || '-'}"`,
      s.tenthYear || '-',
      s.twelfthPercentage || '-',
      `"${s.twelfthBoard || '-'}"`,
      s.twelfthYear || '-',
      `"${s.lateralEntry || 'NO'}"`,
      `"${s.backlogs || 'NO'}"`,
      `"${s.college || 'CITB_0'}"`,
      `"${s.appliedAt ? new Date(s.appliedAt).toLocaleString() : '-'}"`,
      s.currentStage ?? 0,
      `"${s.applicationStatus || '-'}"`,
      `"${s.resumeFileName || '-'}"`,
      `"${s.company || '-'}"`,
      `"${s.jobTitle || '-'}"`,
      `"${s.offeredCTC || '-'}"`,
      `"${s.location || '-'}"`
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join('\t'), ...rows.map((e) => e.join('\t'))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Student_Placement_Status_${currentTab}.xls`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  function handleDownloadPDF() {
    window.print();
  }

  const students = reportData?.students || [];

  return (
    <div className="report-page-container">
      {/* Breadcrumbs */}
      <div className="report-breadcrumbs">
        <Link to="/placement-statistics">Placements</Link>
        <span className="crumb-slash">/</span>
        <Link to={`/placement-cycle/${cycleId}`}>Placement Details</Link>
        <span className="crumb-slash">/</span>
        <span className="crumb-active">Placement Report</span>
      </div>

      <h1 className="report-main-title">Student Placement Status</h1>

      {/* Action Bar & Section Title */}
      <div className="report-toolbar">
        <h2 className="report-section-heading">{getSectionTitle()}</h2>

        <div className="report-actions-row">
          <button
            type="button"
            className={`action-toggle-link ${currentTab === 'offers' ? 'active' : ''}`}
            onClick={() => setSearchParams({ tab: 'offers' })}
          >
            Show Offers
          </button>

          <button
            type="button"
            className={`action-toggle-link ${currentTab === 'placed' ? 'active' : ''}`}
            onClick={() => setSearchParams({ tab: 'placed' })}
          >
            Show Placed Students
          </button>

          <button
            type="button"
            className={`action-toggle-link ${currentTab === 'not_placed' ? 'active' : ''}`}
            onClick={() => setSearchParams({ tab: 'not_placed' })}
          >
            Show Not Placed Students
          </button>

          <button
            type="button"
            className="export-btn"
            onClick={handleDownloadExcel}
          >
            <FileSpreadsheet size={15} />
            <span>Download list as Excel</span>
          </button>

          <button
            type="button"
            className="export-btn"
            onClick={handleDownloadPDF}
          >
            <FileText size={15} />
            <span>Download as PDF</span>
          </button>
        </div>
      </div>

      {error && <div className="api-error-banner">{error}</div>}

      {/* Main Table */}
      <div className="report-table-wrapper">
        <table className="report-status-table">
          <thead>
            <tr>
              <th>Student</th>
              <th>Roll Number</th>
              <th>Company</th>
              <th>Job Title</th>
              <th>Job Source</th>
              <th>Job Profile CTC</th>
              <th>Offered CTC</th>
              <th>Location</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="report-td-empty">
                  Loading student placement status...
                </td>
              </tr>
            ) : students.length === 0 ? (
              <tr>
                <td colSpan={8} className="report-td-empty">
                  No student records found for this view.
                </td>
              </tr>
            ) : (
              students.map((student) => {
                const isHovered = hoveredJobTitle === student.id && student.jobTitle !== '-';
                return (
                  <tr key={student.id} className="report-table-row">
                    <td className="td-student-name">
                      <span className="student-blue-link">{student.name}</span>
                    </td>
                    <td className="td-roll-num">{student.rollNumber}</td>
                    <td className="td-company-name">
                      {student.company && student.company !== '-' ? (
                        <strong>{student.company}</strong>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td
                      className="td-job-title"
                      onMouseEnter={() => setHoveredJobTitle(student.id)}
                      onMouseLeave={() => setHoveredJobTitle(null)}
                    >
                      <div className="job-title-relative">
                        <span>{student.jobTitle}</span>
                        {isHovered && (
                          <div className="job-title-hover-popover">
                            {student.jobTitle}
                          </div>
                        )}
                      </div>
                    </td>
                    <td>{student.jobSource}</td>
                    <td>{student.jobProfileCTC}</td>
                    <td>{student.offeredCTC}</td>
                    <td>{student.location}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <HelpWidget />
    </div>
  );
}

export default StudentPlacementReport;
