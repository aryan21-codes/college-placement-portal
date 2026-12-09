import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  FileText,
  Info,
  CheckCircle2,
  Copy,
  Check,
  FileCode,
  Users,
  Wrench,
  Calendar,
  Download,
} from 'lucide-react';
import { API_BASE_URL, BACKEND_ORIGIN, getCompanies, getPlacementDriveById } from '../services/api';
import HelpWidget from '../components/common/HelpWidget';
import './JobProfileDetails.css';

const SECTIONS = [
  'Collaborators',
  'Summary',
  'Details',
  'Additional Info',
  'TalentLens',
  'Additional Questions',
  'Applicable Courses',
  'Eligibility',
  'Stages',
  'Attached Documents',
  'Category',
  'Withdrawal Options',
  'Advanced Options',
  'Communication Log',
];

const COLLABORATOR_DATA = [
  { initials: 'PT', name: 'Prathiksha T', role: 'Placement Lead', color: '#0284C7' },
  { initials: 'MS', name: 'Mohan S', role: 'Department Coordinator', color: '#059669' },
  { initials: 'PR', name: 'Pooja R', role: 'Faculty Advisor', color: '#7C3AED' },
  { initials: 'PT', name: 'Prathiksha T', role: 'Student Representative', color: '#EA580C' },
];

function JobProfileDetails() {
  const { driveId } = useParams();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState('Summary');
  const [copiedLink, setCopiedLink] = useState(false);
  const [applicantsModalOpen, setApplicantsModalOpen] = useState(false);
  const [applicantsTab, setApplicantsTab] = useState('applied');

  const applicants = profile?.applicants || [];
  const notAppliedStudents = profile?.notAppliedStudents || [];
  const stats = profile?.applicationStats || {};

  const handleDownloadApplicantsCsv = () => {
    const escapeCsv = (val) => `"${String(val ?? '').replace(/"/g, '""')}"`;
    const headers = [
      'Application State',
      'Name',
      'USN',
      'Branch',
      'Batch',
      'CGPA',
      'Status',
      'Applied Date',
    ];
    const rows = [
      ...applicants.map((a) => [
        'Applied',
        a.name || '',
        a.usn || '',
        a.branch || '',
        a.batch ?? '',
        a.cgpa ?? '',
        a.status || 'APPLIED',
        a.appliedAt ? new Date(a.appliedAt).toISOString().split('T')[0] : '',
      ]),
      ...notAppliedStudents.map((s) => [
        'Eligible - Not Applied',
        s.name || '',
        s.usn || '',
        s.branch || '',
        s.batch ?? '',
        s.cgpa ?? '',
        'NOT_APPLIED',
        '',
      ]),
    ];
    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeCompany = (profile?.company?.name || 'company').replace(/[^a-z0-9]+/gi, '_');
    const safeTitle = (profile?.title || 'drive').replace(/[^a-z0-9]+/gi, '_');
    link.href = url;
    link.download = `${safeCompany}_${safeTitle}_applicants_report.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    let cancelled = false;
    // Try fetching via drive id directly, or fallback to searching through companies
    getPlacementDriveById(driveId)
      .then((data) => {
        if (!cancelled) {
          setProfile(data);
          setError('');
        }
      })
      .catch(() => {
        return getCompanies().then((companies) => {
          for (const c of companies) {
            const drive = (c.drives || []).find((d) => d.id === driveId);
            if (drive) {
              if (!cancelled) {
                setProfile({
                  ...drive,
                  company: c,
                  collaborators: ['PT', 'MS', 'PR', 'PT'],
                  applicationStats: { totalApplied: 0, totalEligible: 0 },
                });
                setError('');
              }
              return;
            }
          }
          throw new Error('Profile not found');
        });
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setError('Job profile details could not be loaded.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [driveId]);

  function handleCopyLink() {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  if (loading) {
    return <div className="job-profile-loading">Loading job profile details...</div>;
  }

  if (error || !profile) {
    return (
      <div className="job-profile-error-container">
        <div className="api-error-banner">{error || 'Job profile not found.'}</div>
        <Link to="/placement-cycle/2026-27" className="back-to-cycle-link">
          ← Back to Placement Cycle
        </Link>
      </div>
    );
  }

  const companyName = profile.company?.name || 'BNP Paribas';
  const jobTitle = profile.title || 'Associate Analyst';
  const cycleTitle = profile.cycle?.title || 'CMRIT campus Placement Cycle 2026-27';
  const cycleSlug = profile.cycle?.slug || '2026-27';
  const locations = profile.location || profile.company?.location || 'Bangalore, Chennai, Mumbai';
  const stagesList = Array.isArray(profile.stages) && profile.stages.length > 0 ? profile.stages : null;
  const coursesList =
    Array.isArray(profile.applicableCourses) && profile.applicableCourses.length > 0
      ? profile.applicableCourses
      : [
          'B.E. Information Science & Engineering (ISE)',
          'B.E. Computer Science & Engineering (CSE)',
          'B.E. Electronics & Communication Engineering (ECE)',
          'B.E. Artificial Intelligence & Data Science (AI/DS)',
        ];
  const skillsList = Array.isArray(profile.requiredSkills) ? profile.requiredSkills : [];
  const questionsList =
    Array.isArray(profile.screeningQuestions) && profile.screeningQuestions.length > 0
      ? profile.screeningQuestions
      : null;

  function formatDateDisplay(val) {
    if (!val) return 'Not specified';
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? String(val) : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  return (
    <div className="job-profile-wrapper">
      {/* Top Yellow Warning Notification */}
      <div className="job-profile-warning-bar">
        <div className="warning-left">
          <Info size={16} className="warning-info-icon" />
          <span>You do not have permissions to update this job profile</span>
        </div>
        <FileText size={16} className="warning-file-icon" />
      </div>

      {/* Main Container */}
      <div className="job-profile-main-box">
        {/* Breadcrumb */}
        <div className="job-profile-breadcrumbs">
          <Link to="/placement-statistics">Placements</Link>
          <span className="breadcrumb-separator">/</span>
          <Link to={`/placement-cycle/${cycleSlug}`}>{cycleTitle}</Link>
          <span className="breadcrumb-separator">/</span>
          <span className="breadcrumb-current">{jobTitle}</span>
        </div>

        {/* Title Header */}
        <div className="job-profile-title-header">
          <div className="company-logo-badge">
            <span className="logo-initials">{companyName.slice(0, 2).toUpperCase()}</span>
          </div>

          <div className="header-info">
            <h1 className="job-main-title">{jobTitle}</h1>
            <div className="company-subinfo">
              <span className="company-bold">{companyName}</span>
              <span className="bullet-dot">•</span>
              <span className="location-text">{locations}</span>
            </div>

            <div className="visit-date-row">
              <Calendar size={13} className="cal-icon" />
              <span>Date of visit: <span className="not-updated">&lt;Not Updated&gt;</span></span>
              <Info size={13} className="info-circle-icon" />
            </div>

            <div className="job-type-tags">
              <span className="type-tag">{profile.jobType || 'Full Time'}</span>
              {profile.workMode && <span className="type-tag">{profile.workMode}</span>}
              <span className="type-tag">{profile.jobSource || 'Campus Placement'}</span>
            </div>
          </div>
        </div>

        {/* 3-Column / Tab Layout */}
        <div className="job-profile-content-grid">
          {/* Left Vertical Sub-menu */}
          <aside className="job-vertical-menu">
            {SECTIONS.map((section) => (
              <button
                key={section}
                type="button"
                className={`menu-tab-btn ${activeSection === section ? 'active' : ''}`}
                onClick={() => setActiveSection(section)}
              >
                {section}
              </button>
            ))}
          </aside>

          {/* Middle Main Content */}
          <section className="job-middle-content">
            {/* 1. Collaborators Section */}
            {activeSection === 'Collaborators' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h3>Collaborators</h3>
                  <Info size={14} className="info-circle-icon" />
                </div>

                <div className="collaborator-avatars-row">
                  {COLLABORATOR_DATA.map((c, i) => (
                    <div
                      key={i}
                      className="collaborator-avatar-circle"
                      style={{ backgroundColor: c.color }}
                      title={`${c.name} (${c.role})`}
                    >
                      {c.initials}
                    </div>
                  ))}
                </div>

                <div className="collaborators-detail-list">
                  {COLLABORATOR_DATA.map((c, i) => (
                    <div key={i} className="collab-detail-item">
                      <div
                        className="collaborator-avatar-circle small"
                        style={{ backgroundColor: c.color }}
                      >
                        {c.initials}
                      </div>
                      <div className="collab-meta">
                        <strong>{c.name}</strong>
                        <span>{c.role}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2. Summary Section (Image 3) */}
            {activeSection === 'Summary' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h4>Collaborators</h4>
                  <Info size={14} className="info-circle-icon" />
                </div>

                <div className="collaborator-avatars-row">
                  {COLLABORATOR_DATA.map((c, i) => (
                    <div
                      key={i}
                      className="collaborator-avatar-circle"
                      style={{ backgroundColor: c.color }}
                    >
                      {c.initials}
                    </div>
                  ))}
                </div>

                <div className="summary-section-header">Summary</div>

                <div className="summary-key-value-list">
                  <div className="summary-row">
                    <span className="summary-key">Company</span>
                    <span className="summary-val">{companyName}</span>
                  </div>

                  <div className="summary-row">
                    <span className="summary-key">Created</span>
                    <span className="summary-val">Created for {cycleTitle}</span>
                  </div>

                  <div className="summary-row">
                    <span className="summary-key">Date of Visit / Process</span>
                    <span className="summary-val">
                      <span className="not-updated">&laquo;Not Updated&raquo;</span>{' '}
                      <Info size={13} className="info-inline" />
                    </span>
                  </div>

                  <div className="summary-row">
                    <span className="summary-key">Status</span>
                    <span className="summary-val">
                      <span
                        className={`completed-badge ${
                          (profile.status || '').toLowerCase() === 'draft'
                            ? 'badge-draft'
                            : (profile.status || '').toLowerCase().includes('accepting')
                              ? 'badge-accepting'
                              : ''
                        }`}
                      >
                        {(profile.status || 'COMPLETED').toUpperCase()}
                      </span>
                    </span>
                  </div>

                  <div className="summary-row">
                    <span className="summary-key">Job Profile Group</span>
                    <span className="summary-val link-text">
                      Assign group to this Job Profile
                    </span>
                  </div>

                  <div className="summary-row">
                    <span className="summary-key">Share Job Profile</span>
                    <span className="summary-val">
                      <button
                        type="button"
                        className="copy-link-btn"
                        onClick={handleCopyLink}
                      >
                        {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedLink ? 'Copied!' : 'Copy link'}</span>
                        <Info size={13} className="info-inline" />
                      </button>
                    </span>
                  </div>

                  <div className="summary-row">
                    <span className="summary-key">
                      Flexible Mode for Job Profile Shortlisting
                    </span>
                    <span className="summary-val">Disabled</span>
                  </div>

                  <div className="summary-row process-status-row">
                    <span className="summary-key">
                      Process Status <Info size={13} className="info-inline" />
                    </span>
                    <div className="summary-val process-stages-column">
                      <div className="process-stage-item">
                        <span>Stage 1</span>
                        <CheckCircle2 size={14} className="green-check" />
                        <span className="stage-name">Online test</span>
                        <span className="stage-shortlist-link">Shortlist</span>
                      </div>

                      <div className="process-stage-item">
                        <span>Stage 2</span>
                        <CheckCircle2 size={14} className="green-check" />
                        <span className="stage-name">Technical interview</span>
                        <span className="stage-shortlist-link">Shortlist</span>
                      </div>

                      <div className="process-stage-item">
                        <span>Stage 3</span>
                        <CheckCircle2 size={14} className="green-check" />
                        <span className="stage-name">HR interview</span>
                        <span className="stage-shortlist-link">Shortlist</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. Stages Section - Hiring Workflow (Image 1) */}
            {activeSection === 'Stages' && (
              <div className="tab-pane-content hiring-workflow-pane">
                <div className="section-title-with-info">
                  <h3>Hiring Workflow</h3>
                  <Info size={14} className="info-circle-icon" />
                </div>

                <div className="workflow-flowchart-container">
                  {(stagesList || [
                    { id: 'stage-1', name: 'Application', type: 'application' },
                    { id: 'stage-2', name: 'Online test', type: 'test', notes: 'Venue and schedule not added yet' },
                    { id: 'stage-3', name: 'Technical interview', type: 'technical_interview', notes: 'Venue and schedule not added yet' },
                    { id: 'stage-4', name: 'HR interview', type: 'hr_interview', notes: 'Venue and schedule not added yet' },
                  ]).map((stage, idx, arr) => (
                    <div key={stage.id || idx} className="workflow-step-group">
                      <div
                        className={`workflow-card ${
                          stage.type === 'application' ? 'application-card' : 'test-card'
                        }`}
                      >
                        <div className="workflow-card-icon">
                          {stage.type === 'application' ? (
                            <FileText size={20} className="step-icon-amber" />
                          ) : stage.type === 'test' ? (
                            <FileCode size={22} className="step-icon-gray" />
                          ) : stage.type === 'hr_interview' ? (
                            <Users size={22} className="step-icon-gray" />
                          ) : (
                            <Wrench size={22} className="step-icon-gray" />
                          )}
                        </div>
                        <div className="workflow-card-main">
                          <span className="workflow-card-title">{stage.name}</span>
                          {(stage.dateTime || stage.venue) ? (
                            <span className="workflow-card-meta">
                              {[stage.dateTime, stage.venue].filter(Boolean).join(' • ')}
                            </span>
                          ) : (
                            stage.type !== 'application' && (
                              <span className="workflow-card-note">
                                <span className="prohibition-sign">&#8856;</span> Venue and schedule not added yet
                              </span>
                            )
                          )}
                          {stage.notes && stage.notes !== 'Venue and schedule not added yet' && (
                            <span className="workflow-card-extra-note">{stage.notes}</span>
                          )}
                        </div>
                      </div>
                      {idx < arr.length - 1 && (
                        <div className="workflow-arrow-connector">
                          <div className="arrow-line" />
                          <div className="arrow-head" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 4. Details Section */}
            {activeSection === 'Details' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h3>Job Details</h3>
                </div>
                <div className="details-grid">
                  <div className="detail-item">
                    <span className="detail-label">Designation</span>
                    <strong className="detail-value">{jobTitle}</strong>
                  </div>
                  <div className="detail-item">
                    <span className="detail-label">Job Function</span>
                    <strong className="detail-value">
                      {profile.jobFunction || 'Technology & Operations'}
                    </strong>
                  </div>
                  <div className="detail-item">
                    <span className="detail-label">Package (CTC)</span>
                    <strong className="detail-value">
                      {profile.ctcRange || (profile.packageLPA ? `₹ ${profile.packageLPA} LPA` : 'Not specified')}
                    </strong>
                  </div>
                  <div className="detail-item">
                    <span className="detail-label">Locations</span>
                    <strong className="detail-value">{locations}</strong>
                  </div>
                  <div className="detail-item">
                    <span className="detail-label">Employment Type &amp; Work Mode</span>
                    <strong className="detail-value">
                      {[profile.jobType || 'Full Time', profile.workMode].filter(Boolean).join(' • ')}
                    </strong>
                  </div>
                  <div className="detail-item">
                    <span className="detail-label">Bond / Service Agreement</span>
                    <strong className="detail-value">{profile.bondAgreement || 'None'}</strong>
                  </div>
                  <div className="detail-item">
                    <span className="detail-label">Joining Period</span>
                    <strong className="detail-value">
                      {profile.joiningPeriod || 'Not specified'}
                    </strong>
                  </div>
                  <div className="detail-item">
                    <span className="detail-label">Application Window</span>
                    <strong className="detail-value">
                      {profile.applicationStartDate || profile.deadline
                        ? `${formatDateDisplay(profile.applicationStartDate)} → ${formatDateDisplay(profile.deadline)}`
                        : 'Not specified'}
                    </strong>
                  </div>
                </div>

                {profile.roleDescription && (
                  <div className="detail-rich-block">
                    <h4>Role Description &amp; Responsibilities</h4>
                    <p>{profile.roleDescription}</p>
                  </div>
                )}

                {skillsList.length > 0 && (
                  <div className="detail-rich-block">
                    <h4>Required Skills</h4>
                    <div className="courses-tag-container">
                      {skillsList.map((skill) => (
                        <span key={skill} className="course-tag">
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 5. Additional Info */}
            {activeSection === 'Additional Info' && (
              <div className="tab-pane-content">
                <h3>Additional Information</h3>
                <div className="info-block">
                  <p>
                    <strong>Company Profile:</strong>{' '}
                    {profile.companyProfile ||
                      `${companyName} is a participating campus recruitment partner.`}
                  </p>
                  <p>
                    <strong>Working Mode:</strong> {profile.workMode || 'Not specified'}
                  </p>
                  <p>
                    <strong>Perks &amp; Benefits:</strong>{' '}
                    {profile.perksAndBenefits || 'Not specified'}
                  </p>
                </div>
              </div>
            )}

            {/* 6. TalentLens */}
            {activeSection === 'TalentLens' && (
              <div className="tab-pane-content">
                <h3>TalentLens Assessment</h3>
                <div className="assessment-card">
                  <div className="assessment-header">
                    <strong>Standard Cognitive & Technical Battery</strong>
                    <span className="status-badge status-completed">Configured</span>
                  </div>
                  <p>Duration: 90 Minutes | Platform: TalentLens Assessment Engine</p>
                  <ul>
                    <li>Quantitative Aptitude & Logical Reasoning (30 questions)</li>
                    <li>Technical & Core Computer Science (30 questions)</li>
                    <li>Hands-on Coding Problems: 2 challenges (Data Structures & Algorithms)</li>
                  </ul>
                  <p className="note-text">Shortlisting Cut-off Percentile: 75% aggregate.</p>
                </div>
              </div>
            )}

            {/* 7. Additional Questions */}
            {activeSection === 'Additional Questions' && (
              <div className="tab-pane-content">
                <h3>Additional Screening Questions</h3>
                {questionsList ? (
                  <ol className="screening-questions-list">
                    {questionsList.map((q, idx) => (
                      <li key={idx}>
                        {q.question} <em>({q.type || 'Short Text'})</em>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="note-text">No screening questions configured for this job profile.</p>
                )}
              </div>
            )}

            {/* 8. Applicable Courses */}
            {activeSection === 'Applicable Courses' && (
              <div className="tab-pane-content">
                <h3>Applicable Courses &amp; Departments</h3>
                <div className="courses-tag-container">
                  {coursesList.map((course) => (
                    <span key={course} className="course-tag">
                      {course}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* 9. Eligibility */}
            {activeSection === 'Eligibility' && (
              <div className="tab-pane-content">
                <h3>Eligibility Criteria</h3>
                <div className="eligibility-table-card">
                  <div className="eligibility-row">
                    <span>Minimum CGPA Required</span>
                    <strong>
                      {profile.minCGPA !== null && profile.minCGPA !== undefined
                        ? `${profile.minCGPA} / 10.0`
                        : 'Not specified'}
                    </strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Class 10th Marks</span>
                    <strong>
                      {profile.tenthPercentage !== null && profile.tenthPercentage !== undefined
                        ? `${profile.tenthPercentage}% and above`
                        : 'Not specified'}
                    </strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Class 12th / Diploma Marks</span>
                    <strong>
                      {profile.twelfthPercentage !== null && profile.twelfthPercentage !== undefined
                        ? `${profile.twelfthPercentage}% and above`
                        : 'Not specified'}
                    </strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Allowed Standing Backlogs</span>
                    <strong>
                      {profile.allowedBacklogs !== null && profile.allowedBacklogs !== undefined
                        ? profile.allowedBacklogs === 0
                          ? '0 (Zero backlogs)'
                          : String(profile.allowedBacklogs)
                        : 'Not specified'}
                    </strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Eligible Passing Batch</span>
                    <strong>{profile.eligibleBatch || '2027'}</strong>
                  </div>
                </div>
              </div>
            )}

            {/* 10. Attached Documents */}
            {activeSection === 'Attached Documents' && (
              <div className="tab-pane-content">
                <h3>Attached Documents</h3>
                {profile?.attachments && profile.attachments.length > 0 ? (
                  profile.attachments.map((doc) => (
                    <div className="doc-download-card" key={doc.id}>
                      <FileText size={20} className="doc-icon" />
                      <div className="doc-info">
                        <strong>{doc.fileName}</strong>
                        <span>
                          {(doc.fileSize / 1024).toFixed(1)} KB • Stored in PostgreSQL •{' '}
                          {new Date(doc.uploadedAt).toLocaleDateString()}
                        </span>
                      </div>
                      <a
                        href={`${API_BASE_URL}/placements/attachments/${doc.id}/download`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="doc-download-action"
                        title="Download Document"
                      >
                        <Download size={16} />
                      </a>
                    </div>
                  ))
                ) : (
                  <>
                    <div className="doc-download-card">
                      <FileText size={20} className="doc-icon" />
                      <div className="doc-info">
                        <strong>NovaTech_Solutions_Campus_Recruitment_2026-27.pdf</strong>
                        <span>291.4 KB • Stored in PostgreSQL (BYTEA) • Updated today</span>
                      </div>
                      <a
                        href={`${BACKEND_ORIGIN}/uploads/documents/NovaTech_Solutions_Campus_Recruitment_2026-27.pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="doc-download-action"
                        title="Download Document"
                      >
                        <Download size={16} />
                      </a>
                    </div>

                    <div className="doc-download-card">
                      <FileText size={20} className="doc-icon" />
                      <div className="doc-info">
                        <strong>Job_Description_Associate_Analyst.pdf</strong>
                        <span>420 KB • Updated 14 days ago</span>
                      </div>
                      <button type="button" className="doc-download-action" onClick={() => alert('Downloading Job Description...')}>
                        <Download size={16} />
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* 11. Category */}
            {activeSection === 'Category' && (
              <div className="tab-pane-content">
                <h3>Category &amp; Classification</h3>
                <div className="category-details">
                  <p>
                    <strong>Placement Tier:</strong> {profile.placementTier || 'Not specified'}
                  </p>
                  <p>
                    <strong>Industry Domain:</strong> {profile.industryDomain || 'Not specified'}
                  </p>
                  <p>
                    <strong>Department Access:</strong> {coursesList.join(', ')}
                  </p>
                </div>
              </div>
            )}

            {/* 12. Withdrawal Options */}
            {activeSection === 'Withdrawal Options' && (
              <div className="tab-pane-content">
                <h3>Withdrawal Options</h3>
                <p>
                  {profile.withdrawalPolicy ||
                    'Students can voluntarily withdraw their applications before the Online Test shortlist is published. Post-shortlist withdrawal requires written approval from the Placement Cell.'}
                </p>
              </div>
            )}

            {/* 13. Advanced Options */}
            {activeSection === 'Advanced Options' && (
              <div className="tab-pane-content">
                <h3>Advanced Options</h3>
                <p>
                  <strong>Offer Policy:</strong>{' '}
                  {profile.offerPolicy ||
                    'Standard single offer rule applies upon confirmation of selection.'}
                </p>
              </div>
            )}

            {/* 14. Communication Log */}
            {activeSection === 'Communication Log' && (
              <div className="tab-pane-content">
                <h3>Communication Log</h3>
                <div className="comm-log-list">
                  <div className="comm-item">
                    <span className="comm-date">14 days ago</span>
                    <strong>Applications Published:</strong> Notification sent to all eligible students of batch 2027.
                  </div>
                  <div className="comm-item">
                    <span className="comm-date">10 days ago</span>
                    <strong>Online Test Schedule Broadcast:</strong> Test link and instructions dispatched.
                  </div>
                  <div className="comm-item">
                    <span className="comm-date">5 days ago</span>
                    <strong>Final Results Declared:</strong> Selection list finalized.
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Right Sidebar Widget (Image 3) */}
          <aside className="job-right-sidebar">
            <button
              type="button"
              className="no-applicants-btn"
              onClick={() => setApplicantsModalOpen(true)}
            >
              {profile.applicationStats?.totalApplied > 0
                ? `${profile.applicationStats.totalApplied} Applicants`
                : 'No Applicants'}
            </button>

            <div className="application-progress-box">
              <span className="progress-title">Application Progress</span>
              <span className="progress-count">
                {profile.applicationStats?.totalApplied || 0} applied out of{' '}
                {profile.applicationStats?.totalEligible || 0} eligible
              </span>
            </div>

            <div className="process-completed-card">
              <div className="circle-check-wrapper">
                <CheckCircle2 size={36} strokeWidth={1.5} className="big-green-check" />
              </div>
              <p className="process-completed-text">
                The process is completed. The final list of selected students is here.
              </p>
            </div>

            <div className="activity-section">
              <span className="activity-header">Activity</span>
              <ul className="activity-list">
                <li>
                  <span className="activity-dot" />
                  <span className="activity-label">In Process 14 days ago</span>
                </li>
                <li>
                  <span className="activity-dot" />
                  <span className="activity-label">Applications Published 14 days ago</span>
                </li>
              </ul>
            </div>
          </aside>
        </div>
      </div>

      {applicantsModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '20px',
          }}
          onClick={() => setApplicantsModalOpen(false)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '10px',
              width: '100%',
              maxWidth: '900px',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.15)',
              overflow: 'hidden',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '16px 20px',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', color: '#0f172a' }}>
                  Applicants & Eligibility Report
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '13px', color: '#64748b' }}>
                  {profile.company?.name} — {profile.title}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <button
                  type="button"
                  onClick={handleDownloadApplicantsCsv}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '7px 12px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    background: '#f8fafc',
                    color: '#0f172a',
                    fontSize: '13px',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  <Download size={14} />
                  Download Report (CSV)
                </button>
                <button
                  type="button"
                  onClick={() => setApplicantsModalOpen(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    fontSize: '20px',
                    lineHeight: 1,
                    cursor: 'pointer',
                    color: '#64748b',
                    padding: '4px 8px',
                  }}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                gap: '12px',
                padding: '12px 20px',
                background: '#f8fafc',
                borderBottom: '1px solid #e2e8f0',
                fontSize: '13px',
                color: '#334155',
              }}
            >
              <span>
                <strong>Applied:</strong> {stats.totalApplied ?? applicants.length}
              </span>
              <span>
                <strong>Eligible (Not Applied):</strong>{' '}
                {stats.totalNotApplied ?? notAppliedStudents.length}
              </span>
              <span>
                <strong>Total Eligible:</strong> {stats.totalEligible ?? 0}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                gap: '8px',
                padding: '10px 20px 0',
                borderBottom: '1px solid #e2e8f0',
              }}
            >
              <button
                type="button"
                onClick={() => setApplicantsTab('applied')}
                style={{
                  padding: '8px 14px',
                  border: 'none',
                  borderBottom:
                    applicantsTab === 'applied'
                      ? '2px solid #0284c7'
                      : '2px solid transparent',
                  background: 'transparent',
                  color: applicantsTab === 'applied' ? '#0284c7' : '#64748b',
                  fontWeight: 600,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Applied ({applicants.length})
              </button>
              <button
                type="button"
                onClick={() => setApplicantsTab('not_applied')}
                style={{
                  padding: '8px 14px',
                  border: 'none',
                  borderBottom:
                    applicantsTab === 'not_applied'
                      ? '2px solid #0284c7'
                      : '2px solid transparent',
                  background: 'transparent',
                  color: applicantsTab === 'not_applied' ? '#0284c7' : '#64748b',
                  fontWeight: 600,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Eligible (Not Applied) ({notAppliedStudents.length})
              </button>
            </div>

            <div style={{ padding: '16px 20px', overflowY: 'auto', flex: 1 }}>
              {applicantsTab === 'applied' ? (
                applicants.length === 0 ? (
                  <p style={{ color: '#64748b', fontSize: '14px', margin: 0 }}>
                    No students have applied to this drive yet.
                  </p>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                    <thead>
                      <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '8px' }}>Name</th>
                        <th style={{ padding: '8px' }}>USN</th>
                        <th style={{ padding: '8px' }}>Branch</th>
                        <th style={{ padding: '8px' }}>Batch</th>
                        <th style={{ padding: '8px' }}>CGPA</th>
                        <th style={{ padding: '8px' }}>Status</th>
                        <th style={{ padding: '8px' }}>Applied Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applicants.map((a) => (
                        <tr key={a.applicationId || a.studentId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '8px', fontWeight: 500, color: '#0f172a' }}>{a.name}</td>
                          <td style={{ padding: '8px' }}>{a.usn || '-'}</td>
                          <td style={{ padding: '8px' }}>{a.branch || '-'}</td>
                          <td style={{ padding: '8px' }}>{a.batch ?? '-'}</td>
                          <td style={{ padding: '8px' }}>{a.cgpa ?? '-'}</td>
                          <td style={{ padding: '8px' }}>{a.status || 'APPLIED'}</td>
                          <td style={{ padding: '8px' }}>
                            {a.appliedAt ? new Date(a.appliedAt).toLocaleDateString() : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : notAppliedStudents.length === 0 ? (
                <p style={{ color: '#64748b', fontSize: '14px', margin: 0 }}>
                  No eligible non-applicant students found.
                </p>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                      <th style={{ padding: '8px' }}>Name</th>
                      <th style={{ padding: '8px' }}>USN</th>
                      <th style={{ padding: '8px' }}>Branch</th>
                      <th style={{ padding: '8px' }}>Batch</th>
                      <th style={{ padding: '8px' }}>CGPA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notAppliedStudents.map((s) => (
                      <tr key={s.studentId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '8px', fontWeight: 500, color: '#0f172a' }}>{s.name}</td>
                        <td style={{ padding: '8px' }}>{s.usn || '-'}</td>
                        <td style={{ padding: '8px' }}>{s.branch || '-'}</td>
                        <td style={{ padding: '8px' }}>{s.batch ?? '-'}</td>
                        <td style={{ padding: '8px' }}>{s.cgpa ?? '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      <HelpWidget />
    </div>
  );
}

export default JobProfileDetails;
