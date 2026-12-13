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
  Inbox,
  AlertTriangle,
  Send,
  ExternalLink,
} from 'lucide-react';
import {
  API_BASE_URL,
  BACKEND_ORIGIN,
  getCompanies,
  getPlacementDriveById,
  updateDriveStatus,
  updateDriveSettings,
  sendDriveReminder,
} from '../services/api';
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
  const [applicantsSearch, setApplicantsSearch] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [statusDraft, setStatusDraft] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [maxOffersInput, setMaxOffersInput] = useState('');
  const [maxBeforeInput, setMaxBeforeInput] = useState('');
  const [maxAfterInput, setMaxAfterInput] = useState('');
  const [allowWithdrawInProcess, setAllowWithdrawInProcess] = useState(false);

  const applicants = profile?.applicants || [];
  const notAppliedStudents = profile?.notAppliedStudents || [];
  const stats = profile?.applicationStats || {};
  const totalEligible = stats.totalEligible ?? 0;
  const totalApplied = stats.totalApplied ?? applicants.length;
  const totalNotApplied = stats.totalNotApplied ?? notAppliedStudents.length;
  const eligibleAppliedCount = stats.eligibleAppliedCount ?? Math.min(totalApplied, totalEligible);
  const progressPercent = totalEligible > 0
    ? Math.min(100, Math.round((eligibleAppliedCount / totalEligible) * 100))
    : 0;

  const normalizedSearch = applicantsSearch.trim().toLowerCase();
  const filteredApplicants = normalizedSearch
    ? applicants.filter((a) =>
        [a.name, a.usn, a.branch, a.batch, a.status]
          .some((val) => String(val ?? '').toLowerCase().includes(normalizedSearch))
      )
    : applicants;
  const filteredNotApplied = normalizedSearch
    ? notAppliedStudents.filter((s) =>
        [s.name, s.usn, s.branch, s.batch]
          .some((val) => String(val ?? '').toLowerCase().includes(normalizedSearch))
      )
    : notAppliedStudents;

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
          setStatusDraft(data?.status || 'Accepting Applications');
          setCancelReason(data?.cancellationReason || '');
          setMaxOffersInput(data?.maxOffers ?? '');
          setMaxBeforeInput(data?.maxAttemptsBeforeOffer ?? '');
          setMaxAfterInput(data?.maxAttemptsAfterOffer ?? '');
          setAllowWithdrawInProcess(Boolean(data?.allowWithdrawalInProcess));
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

  async function refreshDrive() {
    const updated = await getPlacementDriveById(driveId);
    setProfile(updated);
    setStatusDraft(updated?.status || 'Accepting Applications');
    setCancelReason(updated?.cancellationReason || '');
    setMaxOffersInput(updated?.maxOffers ?? '');
    setMaxBeforeInput(updated?.maxAttemptsBeforeOffer ?? '');
    setMaxAfterInput(updated?.maxAttemptsAfterOffer ?? '');
    setAllowWithdrawInProcess(Boolean(updated?.allowWithdrawalInProcess));
  }

  async function handleStatusUpdate() {
    if (!statusDraft || actionBusy) return;
    if (statusDraft === 'Cancelled' && !cancelReason.trim()) {
      setError('Please enter a cancellation reason.');
      return;
    }
    setActionBusy(true);
    setError('');
    setActionNotice('');
    try {
      await updateDriveStatus(driveId, {
        status: statusDraft,
        cancellationReason: statusDraft === 'Cancelled' ? cancelReason.trim() : undefined,
      });
      await refreshDrive();
      setActionNotice(`Drive status updated to ${statusDraft}.`);
    } catch (err) {
      setError(err.message || 'Unable to update drive status.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSendReminder() {
    if (actionBusy) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');
    try {
      const res = await sendDriveReminder(driveId, { target: 'NOT_APPLIED' });
      const log = res?.data;
      await refreshDrive();
      setActionNotice(
        `Reminder logged for ${log?.recipientCount ?? 0} eligible student(s) (${log?.deliveryStatus || 'RECORDED'}).`
      );
    } catch (err) {
      setError(err.message || 'Unable to send reminder.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveSettings(e) {
    e?.preventDefault();
    if (actionBusy) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');
    try {
      await updateDriveSettings(driveId, {
        maxOffers: maxOffersInput === '' ? null : Number(maxOffersInput),
        maxAttemptsBeforeOffer: maxBeforeInput === '' ? null : Number(maxBeforeInput),
        maxAttemptsAfterOffer: maxAfterInput === '' ? null : Number(maxAfterInput),
        allowWithdrawalInProcess: allowWithdrawInProcess,
      });
      await refreshDrive();
      setActionNotice('Category & withdrawal settings saved.');
    } catch (err) {
      setError(err.message || 'Unable to save settings.');
    } finally {
      setActionBusy(false);
    }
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
                        <Link to={`/job-profile/${driveId}/applicants?stage=1`} className="stage-shortlist-link">
                          Shortlist
                        </Link>
                      </div>

                      <div className="process-stage-item">
                        <span>Stage 2</span>
                        <CheckCircle2 size={14} className="green-check" />
                        <span className="stage-name">Technical interview</span>
                        <Link to={`/job-profile/${driveId}/applicants?stage=2`} className="stage-shortlist-link">
                          Shortlist
                        </Link>
                      </div>

                      <div className="process-stage-item">
                        <span>Stage 3</span>
                        <CheckCircle2 size={14} className="green-check" />
                        <span className="stage-name">HR interview</span>
                        <Link to={`/job-profile/${driveId}/applicants?stage=3`} className="stage-shortlist-link">
                          Shortlist
                        </Link>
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
                <div className="section-title-with-info">
                  <h3>Additional Information</h3>
                </div>
                <div className="eligibility-table-card info-kv-card">
                  <div className="eligibility-row">
                    <span>Working Mode</span>
                    <strong>{profile.workMode || 'Not specified'}</strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Perks &amp; Benefits</span>
                    <strong>{profile.perksAndBenefits || 'Not specified'}</strong>
                  </div>
                </div>
                <div className="detail-rich-block">
                  <h4>Company Profile</h4>
                  <p>
                    {profile.companyProfile ||
                      `${companyName} is a participating campus recruitment partner.`}
                  </p>
                </div>
              </div>
            )}

            {/* 6. TalentLens */}
            {activeSection === 'TalentLens' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h3>TalentLens Assessment</h3>
                </div>
                <div className="assessment-card">
                  <div className="assessment-header">
                    <strong>Standard Cognitive &amp; Technical Battery</strong>
                    <span className="status-badge status-completed">Configured</span>
                  </div>
                  <p className="assessment-meta">
                    Duration: 90 Minutes &bull; Platform: TalentLens Assessment Engine
                  </p>
                  <ul className="assessment-list">
                    <li>Quantitative Aptitude &amp; Logical Reasoning (30 questions)</li>
                    <li>Technical &amp; Core Computer Science (30 questions)</li>
                    <li>Hands-on Coding Problems: 2 challenges (Data Structures &amp; Algorithms)</li>
                  </ul>
                  <p className="note-text">Shortlisting Cut-off Percentile: 75% aggregate.</p>
                </div>
              </div>
            )}

            {/* 7. Additional Questions */}
            {activeSection === 'Additional Questions' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h3>Additional Screening Questions</h3>
                </div>
                {questionsList ? (
                  <ol className="screening-questions-list">
                    {questionsList.map((q, idx) => (
                      <li key={idx} className="screening-question-item">
                        <span className="question-text">{q.question}</span>
                        <span className="question-type-pill">{q.type || 'Short Text'}</span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="empty-state-note">
                    No screening questions configured for this job profile.
                  </div>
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
                <div className="section-title-with-info">
                  <h3>Category &amp; Classification</h3>
                </div>
                <div className="eligibility-table-card category-details">
                  <div className="eligibility-row">
                    <span>Placement Tier</span>
                    <strong>{profile.placementTier || 'Not specified'}</strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Industry Domain</span>
                    <strong>{profile.industryDomain || 'Not specified'}</strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Department Access</span>
                    <strong>{coursesList.join(', ')}</strong>
                  </div>
                </div>

                <form className="settings-form-card" onSubmit={handleSaveSettings}>
                  <h4>Category Offer &amp; Attempt Caps</h4>
                  <div className="settings-inputs-grid">
                    <label>
                      <span>Max offers in this category</span>
                      <input
                        type="number"
                        min="0"
                        placeholder="Unlimited"
                        value={maxOffersInput}
                        onChange={(e) => setMaxOffersInput(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Max attempts before any offer</span>
                      <input
                        type="number"
                        min="0"
                        placeholder="Unlimited"
                        value={maxBeforeInput}
                        onChange={(e) => setMaxBeforeInput(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Max attempts after any offer</span>
                      <input
                        type="number"
                        min="0"
                        placeholder="Unlimited"
                        value={maxAfterInput}
                        onChange={(e) => setMaxAfterInput(e.target.value)}
                      />
                    </label>
                  </div>
                  <button type="submit" className="save-settings-btn" disabled={actionBusy}>
                    Save Category Rules
                  </button>
                </form>
              </div>
            )}

            {/* 12. Withdrawal Options */}
            {activeSection === 'Withdrawal Options' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h3>Withdrawal Options</h3>
                </div>
                <div className="policy-card">
                  <p>
                    {profile.withdrawalPolicy ||
                      'Students can voluntarily withdraw their applications before the Online Test shortlist is published. Post-shortlist withdrawal requires written approval from the Placement Cell.'}
                  </p>
                </div>
                <label className="withdrawal-toggle-row">
                  <input
                    type="checkbox"
                    checked={allowWithdrawInProcess}
                    onChange={(e) => setAllowWithdrawInProcess(e.target.checked)}
                  />
                  <span>Allow student application withdrawal after the job profile is in process?</span>
                </label>
                <button
                  type="button"
                  className="save-settings-btn"
                  disabled={actionBusy}
                  onClick={handleSaveSettings}
                >
                  Save Withdrawal Option
                </button>
              </div>
            )}

            {/* 13. Advanced Options */}
            {activeSection === 'Advanced Options' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h3>Advanced Options</h3>
                </div>
                <div className="eligibility-table-card policy-kv-card">
                  <div className="eligibility-row">
                    <span>Offer Policy</span>
                    <strong>
                      {profile.offerPolicy ||
                        'Standard single offer rule applies upon confirmation of selection.'}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* 14. Communication Log */}
            {activeSection === 'Communication Log' && (
              <div className="tab-pane-content">
                <div className="section-title-with-info">
                  <h3>Communication Log</h3>
                </div>
                {Array.isArray(profile.communicationLogs) && profile.communicationLogs.length > 0 ? (
                  <div className="comm-log-list">
                    {profile.communicationLogs.map((item) => (
                      <div key={item.id} className="comm-item">
                        <span className="comm-date">
                          {new Date(item.createdAt).toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </span>
                        <div className="comm-body">
                          <strong>
                            {item.subject} ({item.recipientCount} recipients &bull; {item.deliveryStatus})
                          </strong>
                          <p>{item.message}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="empty-state-note">
                    No communications or reminder emails have been sent for this job profile yet.
                  </div>
                )}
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
              {totalApplied > 0
                ? `${totalApplied} ${totalApplied === 1 ? 'Applicant' : 'Applicants'}`
                : 'No Applicants'}
            </button>

            <Link to={`/job-profile/${driveId}/applicants`} className="open-ats-link">
              <span>Open Full Applicants Workspace</span>
              <ExternalLink size={13} />
            </Link>

            {actionNotice && <div className="sidebar-notice-banner">{actionNotice}</div>}

            <div className="application-progress-box">
              <div className="progress-header-row">
                <span className="progress-title">Application Progress</span>
                <span className="progress-percent">{progressPercent}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              <div className="progress-stats-grid">
                <div className="progress-stat-row">
                  <span>Eligible applicants</span>
                  <strong>{totalEligible}</strong>
                </div>
                <div className="progress-stat-row">
                  <span>Applied</span>
                  <strong>{totalApplied}</strong>
                </div>
                <div className="progress-stat-row">
                  <span>Eligible (not applied)</span>
                  <strong>{totalNotApplied}</strong>
                </div>
              </div>
            </div>

            {(() => {
              const s = (profile.status || '').toLowerCase();
              if (s === 'cancelled') {
                return (
                  <div className="process-cancelled-card">
                    <AlertTriangle size={34} strokeWidth={1.6} className="big-red-alert" />
                    <p className="process-cancelled-title">This job profile has been cancelled.</p>
                    {profile.cancellationReason && (
                      <p className="process-cancelled-reason">"{profile.cancellationReason}"</p>
                    )}
                  </div>
                );
              }
              if (s.includes('accepting') || s.includes('open')) {
                return (
                  <div className="process-open-card">
                    <Inbox size={32} strokeWidth={1.5} className="big-blue-inbox" />
                    <p className="process-open-text">
                      Eligible students can apply for <strong>{jobTitle}</strong>.
                      {profile.deadline
                        ? ` Deadline: ${formatDateDisplay(profile.deadline)}.`
                        : ''}
                    </p>
                    <button
                      type="button"
                      className="send-reminder-btn"
                      disabled={actionBusy}
                      onClick={handleSendReminder}
                    >
                      <Send size={13} />
                      <span>Send Reminder Email</span>
                    </button>
                  </div>
                );
              }
              if (s === 'completed') {
                return (
                  <div className="process-completed-card">
                    <div className="circle-check-wrapper">
                      <CheckCircle2 size={36} strokeWidth={1.5} className="big-green-check" />
                    </div>
                    <p className="process-completed-text">
                      The process is completed.{' '}
                      <Link to={`/job-profile/${driveId}/applicants`} className="status-inline-link">
                        View applicants &amp; selections
                      </Link>
                      .
                    </p>
                  </div>
                );
              }
              return (
                <div className="process-completed-card">
                  <p className="process-completed-text">
                    Current drive status: <strong>{profile.status || 'In Process'}</strong>
                  </p>
                </div>
              );
            })()}

            <div className="status-lifecycle-card">
              <span className="activity-header">Manage Drive Status</span>
              <select
                className="status-lifecycle-select"
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value)}
              >
                {[
                  'Draft',
                  'Accepting Applications',
                  'Closed For Applications',
                  'Applications Published',
                  'In Process',
                  'Hold',
                  'Completed',
                  'Cancelled',
                ].map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              {statusDraft === 'Cancelled' && (
                <input
                  type="text"
                  className="status-cancel-input"
                  placeholder="Cancellation reason..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                />
              )}
              <button
                type="button"
                className="status-save-btn"
                disabled={actionBusy}
                onClick={handleStatusUpdate}
              >
                Update Status
              </button>
            </div>

            <div className="activity-section">
              <span className="activity-header">Activity</span>
              <ul className="activity-list">
                {(Array.isArray(profile.activity) && profile.activity.length > 0
                  ? profile.activity
                  : [{ text: profile.status || 'Active', timestamp: 'Recently' }]
                ).map((item, idx) => (
                  <li key={item.id || idx}>
                    <span className="activity-dot" />
                    <span className="activity-label">
                      {item.text} {item.timestamp ? `• ${item.timestamp}` : ''}
                    </span>
                  </li>
                ))}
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

            <div className="applicants-summary-bar">
              <span>
                <strong>Applied:</strong> {totalApplied}
              </span>
              <span>
                <strong>Eligible (Not Applied):</strong> {totalNotApplied}
              </span>
              <span>
                <strong>Total Eligible:</strong> {totalEligible}
              </span>
              <input
                type="search"
                className="applicants-search-input"
                placeholder="Filter by name, USN, branch..."
                value={applicantsSearch}
                onChange={(e) => setApplicantsSearch(e.target.value)}
              />
            </div>

            <div className="applicants-modal-tabs">
              <button
                type="button"
                className={`applicants-tab-btn ${applicantsTab === 'applied' ? 'active' : ''}`}
                onClick={() => setApplicantsTab('applied')}
              >
                Applied ({filteredApplicants.length}{normalizedSearch ? ` / ${applicants.length}` : ''})
              </button>
              <button
                type="button"
                className={`applicants-tab-btn ${applicantsTab === 'not_applied' ? 'active' : ''}`}
                onClick={() => setApplicantsTab('not_applied')}
              >
                Eligible (Not Applied) ({filteredNotApplied.length}{normalizedSearch ? ` / ${notAppliedStudents.length}` : ''})
              </button>
            </div>

            <div className="applicants-modal-body">
              {applicantsTab === 'applied' ? (
                filteredApplicants.length === 0 ? (
                  <p className="applicants-empty-text">
                    {normalizedSearch
                      ? 'No applied students match your filter.'
                      : 'No students have applied to this drive yet.'}
                  </p>
                ) : (
                  <table className="applicants-table">
                    <thead>
                      <tr>
                        <th>Name</th>
                        <th>USN</th>
                        <th>Branch</th>
                        <th>Batch</th>
                        <th>CGPA</th>
                        <th>Status</th>
                        <th>Applied Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredApplicants.map((a) => (
                        <tr key={a.applicationId || a.studentId}>
                          <td className="applicants-name-cell">{a.name}</td>
                          <td>{a.usn || '-'}</td>
                          <td>{a.branch || '-'}</td>
                          <td>{a.batch ?? '-'}</td>
                          <td>{a.cgpa ?? '-'}</td>
                          <td>{a.status || 'APPLIED'}</td>
                          <td>
                            {a.appliedAt ? new Date(a.appliedAt).toLocaleDateString() : '-'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              ) : filteredNotApplied.length === 0 ? (
                <p className="applicants-empty-text">
                  {normalizedSearch
                    ? 'No eligible non-applicant students match your filter.'
                    : 'No eligible non-applicant students found.'}
                </p>
              ) : (
                <table className="applicants-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>USN</th>
                      <th>Branch</th>
                      <th>Batch</th>
                      <th>CGPA</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredNotApplied.map((s) => (
                      <tr key={s.studentId}>
                        <td className="applicants-name-cell">{s.name}</td>
                        <td>{s.usn || '-'}</td>
                        <td>{s.branch || '-'}</td>
                        <td>{s.batch ?? '-'}</td>
                        <td>{s.cgpa ?? '-'}</td>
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
