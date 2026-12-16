const APPLICANT_REPORT_HEADERS = [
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
  'Last Edited',
];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}/${date.getFullYear()}`;
}

function formatDateTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const hours = date.getHours();
  const hour12 = hours % 12 || 12;
  return `${date.getFullYear()} ${months[date.getMonth()]} ${String(date.getDate()).padStart(2, '0')} ${String(hour12).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')} ${hours >= 12 ? 'PM' : 'AM'}`;
}

function rowCells(student, index) {
  const resumeUrl = /^https?:\/\//i.test(String(student.resumeUrl || '').trim())
    ? String(student.resumeUrl).trim()
    : '';
  return [
    index + 1,
    student.supersetId || '-',
    student.name || '-',
    student.usn || student.rollNumber || '-',
    student.department || student.branch || '-',
    student.course || student.branch || '-',
    student.program || 'B.E.',
    student.currentTerm ?? 7,
    student.mobile || '-',
    student.email || '-',
    student.gender || '-',
    formatDate(student.dateOfBirth),
    student.category || '-',
    student.currentAddress || '-',
    student.permanentAddress || '-',
    student.cgpa ?? '-',
    student.tenthPercentage ?? '-',
    student.tenthBoard || '-',
    student.tenthYear ?? '-',
    student.twelfthPercentage ?? '-',
    student.twelfthBoard || '-',
    student.twelfthYear ?? '-',
    student.lateralEntry || 'NO',
    student.backlogs || 'NO',
    student.college || 'CITB_0',
    formatDateTime(student.appliedAt),
    student.currentStage ?? 0,
    student.applicationStatus || '-',
    student.resumeFileName || '-',
    resumeUrl ? { text: 'Link', href: resumeUrl } : '-',
    formatDateTime(student.lastEdited || student.appliedAt),
  ];
}

/** Download a styled, Excel-readable report using the Superset-compatible 31-column layout. */
export function downloadApplicantReport(rows, { title, filename }) {
  const headerCells = APPLICANT_REPORT_HEADERS.map(
    (header) => `<th style="background-color:#008080;color:#ffffff;font-weight:bold;border:1px solid #d1d5db;padding:6px 10px;text-align:left;white-space:nowrap;">${escapeHtml(header)}</th>`
  ).join('');
  const bodyRows = rows.map((student, index) => {
    const cells = rowCells(student, index);
    return `<tr>${cells.map((value) => {
      const cellStyle = 'border:1px solid #e5e7eb;padding:5px 8px;white-space:nowrap;mso-number-format:"\\@";';
      if (value && typeof value === 'object' && value.href) {
        return `<td style="${cellStyle}"><a href="${escapeHtml(value.href)}">${escapeHtml(value.text)}</a></td>`;
      }
      return `<td style="${cellStyle}">${escapeHtml(value)}</td>`;
    }).join('')}</tr>`;
  }).join('');
  const generatedAt = formatDateTime(new Date());
  const safeTitle = escapeHtml(title);
  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8" /></head>
<body>
  <table border="1" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">
    <tr><td colspan="31">&nbsp;</td></tr>
    <tr><td></td><td colspan="10" style="font-weight:bold;font-size:12pt;padding:6px 4px;">${safeTitle}</td><td colspan="20"></td></tr>
    <tr><td colspan="31">&nbsp;</td></tr>
    <tr>${headerCells}</tr>
    ${bodyRows}
    <tr><td colspan="31">&nbsp;</td></tr>
    <tr><td colspan="31" style="font-size:10pt;color:#475569;">Generated at ${escapeHtml(generatedAt)}</td></tr>
  </table>
</body>
</html>`;
  const blob = new Blob(['\uFEFF', html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
