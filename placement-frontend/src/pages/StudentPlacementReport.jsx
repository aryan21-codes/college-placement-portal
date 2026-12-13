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

  function formatDob(dateValue) {
    if (!dateValue) return '-';
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return '-';
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
  }

  function formatReportDateTime(dateValue) {
    if (!dateValue) return '-';
    const d = new Date(dateValue);
    if (Number.isNaN(d.getTime())) return '-';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const year = d.getFullYear();
    const mon = months[d.getMonth()];
    const day = String(d.getDate()).padStart(2, '0');
    let hours = d.getHours();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    const hh = String(hours).padStart(2, '0');
    const min = String(d.getMinutes()).padStart(2, '0');
    return `${year} ${mon} ${day} ${hh}:${min} ${ampm}`;
  }

  function escapeHtml(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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
      'Resume Link',
      'Last Edited'
    ];

    const titleText = `LIST OF APPLICANTS - ${getSectionTitle().toUpperCase()} (${(reportData?.cycle?.title || cycleId).toUpperCase()})`;
    const generatedAt = formatReportDateTime(new Date());

    const headerCells = headers
      .map(
        (h) =>
          `<th style="background-color:#008080;color:#ffffff;font-weight:bold;border:1px solid #d1d5db;padding:6px 10px;text-align:left;white-space:nowrap;">${escapeHtml(h)}</th>`
      )
      .join('');

    const bodyRows = reportData.students
      .map((s, idx) => {
        const safeResumeUrl =
          s.resumeUrl && /^https?:\/\//i.test(String(s.resumeUrl).trim())
            ? String(s.resumeUrl).trim()
            : '';

        const cells = [
          idx + 1,
          s.supersetId || '-',
          s.name || '-',
          s.rollNumber || '-',
          s.department || '-',
          s.course || '-',
          s.program || '-',
          s.currentTerm ?? 7,
          s.mobile || '-',
          s.email || '-',
          s.gender || '-',
          formatDob(s.dateOfBirth),
          s.category || '-',
          s.currentAddress || '-',
          s.permanentAddress || '-',
          s.cgpa ?? '-',
          s.tenthPercentage ?? '-',
          s.tenthBoard || '-',
          s.tenthYear ?? '-',
          s.twelfthPercentage ?? '-',
          s.twelfthBoard || '-',
          s.twelfthYear ?? '-',
          s.lateralEntry || 'NO',
          s.backlogs || 'NO',
          s.college || 'CITB_0',
          formatReportDateTime(s.appliedAt),
          s.currentStage ?? 0,
          s.applicationStatus || '-',
          s.resumeFileName || '-',
          safeResumeUrl ? { text: 'Link', href: safeResumeUrl } : '-',
          formatReportDateTime(s.lastEdited || s.appliedAt)
        ];

        const tds = cells
          .map((val) => {
            if (val && typeof val === 'object' && val.href) {
              return `<td style="border:1px solid #e5e7eb;padding:5px 8px;white-space:nowrap;"><a href="${escapeHtml(val.href)}">${escapeHtml(val.text)}</a></td>`;
            }
            return `<td style="border:1px solid #e5e7eb;padding:5px 8px;white-space:nowrap;">${escapeHtml(val)}</td>`;
          })
          .join('');

        return `<tr>${tds}</tr>`;
      })
      .join('');

    const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8" /></head>
<body>
  <table border="1" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">
    <tr><td colspan="31">&nbsp;</td></tr>
    <tr>
      <td></td>
      <td colspan="10" style="font-weight:bold;font-size:12pt;padding:6px 4px;">${escapeHtml(titleText)}</td>
      <td colspan="20"></td>
    </tr>
    <tr><td colspan="31">&nbsp;</td></tr>
    <tr>${headerCells}</tr>
    ${bodyRows}
    <tr><td colspan="31">&nbsp;</td></tr>
    <tr><td colspan="31" style="font-size:10pt;color:#475569;">Generated at ${escapeHtml(generatedAt)}</td></tr>
  </table>
</body>
</html>`;

    const blob = new Blob(['\uFEFF', html], {
      type: 'application/vnd.ms-excel;charset=utf-8;'
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Student_Placement_Status_${currentTab}.xls`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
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
                      <Link to={`/students/${student.id}`} className="student-blue-link">
                        {student.name}
                      </Link>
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
