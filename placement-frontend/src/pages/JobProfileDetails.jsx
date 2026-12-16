import { useEffect, useRef, useState } from 'react';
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
  Plus,
  Trash2,
  ChevronDown,
  ChevronUp,
  Pencil,
} from 'lucide-react';
import {
  API_BASE_URL,
  BACKEND_ORIGIN,
  getCompanies,
  getPlacementDriveById,
  updateDriveStatus,
  updateDriveSettings,
  updateDriveProfile,
  updateDriveQuestions,
  updateDriveStages,
  updateDriveTalentLens,
  sendDriveReminder,
} from '../services/api';
import HelpWidget from '../components/common/HelpWidget';
import { downloadApplicantReport } from '../utils/applicantReportExport';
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

function toSectionId(section) {
  return `section-${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
}

function JobProfileDetails() {
  const { driveId } = useParams();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState('Summary');
  const [copiedLink, setCopiedLink] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [applicantsModalOpen, setApplicantsModalOpen] = useState(false);
  const [applicantsTab, setApplicantsTab] = useState('applied');
  const [applicantsSearch, setApplicantsSearch] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Status & Settings state
  const [statusDraft, setStatusDraft] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [maxOffersInput, setMaxOffersInput] = useState('');
  const [maxBeforeInput, setMaxBeforeInput] = useState('');
  const [maxAfterInput, setMaxAfterInput] = useState('');
  const [allowWithdrawInProcess, setAllowWithdrawInProcess] = useState(false);
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);

  // Inline Summary editing state
  const [editingSummaryMeta, setEditingSummaryMeta] = useState(false);
  const [dateOfVisitDraft, setDateOfVisitDraft] = useState('');
  const [jobGroupDraft, setJobGroupDraft] = useState('');
  const [flexibleModeDraft, setFlexibleModeDraft] = useState(false);

  // Inline Screening Questions state
  const [addingQuestion, setAddingQuestion] = useState(false);
  const [newQuestionText, setNewQuestionText] = useState('');
  const [newQuestionType, setNewQuestionType] = useState('Short Text');

  // Inline Stages editing state
  const [editingStages, setEditingStages] = useState(false);
  const [stagesDraft, setStagesDraft] = useState([]);

  // TalentLens configuration state
  const [editingTalentLens, setEditingTalentLens] = useState(false);
  const [tlEnabled, setTlEnabled] = useState(false);
  const [tlMinScore, setTlMinScore] = useState(50);
  const [tlSkillsWeight, setTlSkillsWeight] = useState(45);
  const [tlCgpaWeight, setTlCgpaWeight] = useState(25);
  const [tlAcademicsWeight, setTlAcademicsWeight] = useState(15);
  const [tlExperienceWeight, setTlExperienceWeight] = useState(15);

  const sectionRefs = useRef({});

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

  function syncDraftsFromProfile(data) {
    setStatusDraft(data?.status || 'Accepting Applications');
    setCancelReason(data?.cancellationReason || '');
    setMaxOffersInput(data?.maxOffers ?? '');
    setMaxBeforeInput(data?.maxAttemptsBeforeOffer ?? '');
    setMaxAfterInput(data?.maxAttemptsAfterOffer ?? '');
    setAllowWithdrawInProcess(Boolean(data?.allowWithdrawalInProcess));
    setDateOfVisitDraft(data?.dateOfVisit || '');
    setJobGroupDraft(data?.jobProfileGroup || '');
    setFlexibleModeDraft(Boolean(data?.flexibleShortlistingMode));
    setStagesDraft(Array.isArray(data?.stages) ? data.stages.map((s) => ({ ...s })) : []);
    const tl = data?.talentLensConfig || {};
    setTlEnabled(Boolean(tl.enabled));
    setTlMinScore(tl.minMatchScore ?? 50);
    setTlSkillsWeight(tl.weights?.skills ?? 45);
    setTlCgpaWeight(tl.weights?.cgpa ?? 25);
    setTlAcademicsWeight(tl.weights?.academics ?? 15);
    setTlExperienceWeight(tl.weights?.experience ?? 15);
  }

  useEffect(() => {
    let cancelled = false;
    setLogoFailed(false);
    getPlacementDriveById(driveId)
      .then((data) => {
        if (!cancelled) {
          setProfile(data);
          syncDraftsFromProfile(data);
          setError('');
        }
      })
      .catch(() => {
        return getCompanies().then((companies) => {
          for (const c of companies) {
            const drive = (c.drives || []).find((d) => d.id === driveId);
            if (drive) {
              if (!cancelled) {
                const fallbackData = {
                  ...drive,
                  company: c,
                  collaborators: [
                    { initials: 'PC', name: 'Placement Cell', role: 'Coordinator', color: '#0284C7' },
                  ],
                  applicationStats: { totalApplied: 0, totalEligible: 0, totalNotApplied: 0 },
                };
                setProfile(fallbackData);
                syncDraftsFromProfile(fallbackData);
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

  // Scroll-spy to highlight active left-nav section
  useEffect(() => {
    if (!profile) return;
    const handleScroll = () => {
      let current = SECTIONS[0];
      for (const sec of SECTIONS) {
        const el = sectionRefs.current[sec];
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 170) {
            current = sec;
          }
        }
      }
      setActiveSection(current);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [profile]);

  function scrollToSection(section) {
    setActiveSection(section);
    const el = sectionRefs.current[section];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  const handleDownloadApplicantsCsv = () => {
    const safeCompany = (profile?.company?.name || 'company').replace(/[^a-z0-9]+/gi, '_');
    const safeTitle = (profile?.title || 'drive').replace(/[^a-z0-9]+/gi, '_');
    const cycleTitle = profile?.cycle?.title || 'Campus Placement';
    downloadApplicantReport([...applicants, ...notAppliedStudents], {
      title: `LIST OF APPLICANTS FOR ${profile?.title || 'JOB PROFILE'} AT ${profile?.company?.name || 'COMPANY'} ${cycleTitle}`,
      filename: `${safeCompany}_${safeTitle}_applicants_report.xls`,
    });
  };

  function handleCopyLink() {
    navigator.clipboard.writeText(window.location.href);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  async function refreshDrive() {
    const updated = await getPlacementDriveById(driveId);
    setProfile(updated);
    syncDraftsFromProfile(updated);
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

  async function handleSaveSummaryMeta(e) {
    e?.preventDefault();
    if (actionBusy) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');
    try {
      await updateDriveProfile(driveId, {
        dateOfVisit: dateOfVisitDraft,
        jobProfileGroup: jobGroupDraft,
        flexibleShortlistingMode: flexibleModeDraft,
      });
      await refreshDrive();
      setEditingSummaryMeta(false);
      setActionNotice('Summary metadata updated.');
    } catch (err) {
      setError(err.message || 'Unable to update summary metadata.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleAddQuestion(e) {
    e.preventDefault();
    if (!newQuestionText.trim() || actionBusy) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');
    try {
      const existing = Array.isArray(profile?.screeningQuestions) ? profile.screeningQuestions : [];
      const next = [
        ...existing,
        { question: newQuestionText.trim(), type: newQuestionType, required: true },
      ];
      await updateDriveQuestions(driveId, next);
      await refreshDrive();
      setNewQuestionText('');
      setAddingQuestion(false);
      setActionNotice('Screening question added.');
    } catch (err) {
      setError(err.message || 'Unable to add question.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleRemoveQuestion(idx) {
    if (actionBusy) return;
    setActionBusy(true);
    setError('');
    try {
      const existing = Array.isArray(profile?.screeningQuestions) ? profile.screeningQuestions : [];
      const next = existing.filter((_, i) => i !== idx);
      await updateDriveQuestions(driveId, next);
      await refreshDrive();
      setActionNotice('Screening question removed.');
    } catch (err) {
      setError(err.message || 'Unable to remove question.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveStages(e) {
    e.preventDefault();
    if (actionBusy) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');
    try {
      await updateDriveStages(driveId, stagesDraft);
      await refreshDrive();
      setEditingStages(false);
      setActionNotice('Hiring workflow stages updated.');
    } catch (err) {
      setError(err.message || 'Unable to update stages.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveTalentLens(e) {
    e.preventDefault();
    if (actionBusy) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');
    try {
      await updateDriveTalentLens(driveId, {
        enabled: tlEnabled,
        minMatchScore: Number(tlMinScore) || 0,
        weights: {
          skills: Number(tlSkillsWeight) || 0,
          cgpa: Number(tlCgpaWeight) || 0,
          academics: Number(tlAcademicsWeight) || 0,
          experience: Number(tlExperienceWeight) || 0,
        },
      });
      await refreshDrive();
      setEditingTalentLens(false);
      setActionNotice(
        tlEnabled ? 'TalentLens Profile Match enabled and scores updated.' : 'TalentLens Profile Match disabled.'
      );
    } catch (err) {
      setError(err.message || 'Unable to save TalentLens configuration.');
    } finally {
      setActionBusy(false);
    }
  }

  if (loading) {
    return <div className="job-profile-loading">Loading job profile details...</div>;
  }

  if (error && !profile) {
    return (
      <div className="job-profile-error-container">
        <div className="api-error-banner">{error || 'Job profile not found.'}</div>
        <Link to="/placement-cycle/2026-27" className="back-to-cycle-link">
          ← Back to Placement Cycle
        </Link>
      </div>
    );
  }

  const companyName = profile.company?.name || 'Company';
  const companyLogoUrl = profile.company?.logoUrl || null;
  const jobTitle = profile.title || 'Job Profile';
  const cycleTitle = profile.cycle?.title || 'CMRIT campus Placement Cycle 2026-27';
  const cycleSlug = profile.cycle?.slug || '2026-27';
  const locations = profile.location || profile.company?.location || 'Bangalore';
  const stagesList = Array.isArray(profile.stages) && profile.stages.length > 0 ? profile.stages : [];
  const collaboratorsList = Array.isArray(profile.collaborators) && profile.collaborators.length > 0
    ? profile.collaborators.map((c, idx) =>
        typeof c === 'object' && c !== null
          ? c
          : {
              initials: String(c).slice(0, 2).toUpperCase(),
              name: String(c),
              role: 'Coordinator',
              color: ['#0284C7', '#059669', '#7C3AED', '#EA580C'][idx % 4],
            }
      )
    : [{ initials: 'PC', name: 'Placement Cell', role: 'Coordinator', color: '#0284C7' }];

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
      : [];

  function formatDateDisplay(val) {
    if (!val) return 'Not specified';
    const d = new Date(val);
    return Number.isNaN(d.getTime())
      ? String(val)
      : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  }

  return (
    <div className="job-profile-wrapper">
      <div className="job-profile-main-box">
        {/* Sticky Job Profile Header */}
        <div className="job-sticky-header">
          <div className="job-profile-breadcrumbs">
            <Link to="/placement-statistics">Placements</Link>
            <span className="breadcrumb-separator">/</span>
            <Link to={`/placement-cycle/${cycleSlug}`}>{cycleTitle}</Link>
            <span className="breadcrumb-separator">/</span>
            <span className="breadcrumb-current">{jobTitle}</span>
          </div>

          <div className="job-profile-title-header">
            <div className="company-logo-badge">
              {companyLogoUrl && !logoFailed ? (
                <img
                  src={companyLogoUrl}
                  alt={companyName}
                  className="company-logo-img"
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <span className="logo-initials">{companyName.slice(0, 2).toUpperCase()}</span>
              )}
            </div>

            <div className="header-info">
              <h1 className="job-main-title">{jobTitle}</h1>
              <div className="company-subinfo">
                <span className="company-bold">{companyName}</span>
                <span className="bullet-dot">&bull;</span>
                <span className="location-text">{locations}</span>
              </div>

              <div className="visit-date-row">
                <Calendar size={13} className="cal-icon" />
                <span>
                  Date of visit:{' '}
                  {profile.dateOfVisit ? (
                    <strong>{profile.dateOfVisit}</strong>
                  ) : (
                    <span className="not-updated">&lt;Not Updated&gt;</span>
                  )}
                </span>
              </div>

              <div className="job-type-tags">
                <span className="type-tag">{profile.jobType || 'Full Time'}</span>
                {profile.workMode && <span className="type-tag">{profile.workMode}</span>}
                <span className="type-tag">{profile.jobSource || 'Campus Placement'}</span>
              </div>
            </div>
          </div>
        </div>

        {error && <div className="api-error-banner">{error}</div>}

        {/* 3-Column Scrollable Anchor Layout */}
        <div className="job-profile-content-grid">
          <aside className="job-vertical-menu">
            {SECTIONS.map((section) => (
              <button
                key={section}
                type="button"
                className={`menu-tab-btn ${activeSection === section ? 'active' : ''}`}
                onClick={() => scrollToSection(section)}
              >
                {section}
              </button>
            ))}
          </aside>

          {/* Scrollable All-Sections Middle Column */}
          <section className="job-middle-content job-scrollable-sections">
            {/* 1. Collaborators */}
            <div
              id={toSectionId('Collaborators')}
              ref={(el) => {
                sectionRefs.current['Collaborators'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <div className="section-title-with-info">
                <h3>Collaborators</h3>
                <Info size={14} className="info-circle-icon" />
              </div>
              <div className="collaborator-avatars-row">
                {collaboratorsList.map((c, i) => (
                  <div
                    key={i}
                    className="collaborator-avatar-circle has-tooltip"
                    style={{ backgroundColor: c.color }}
                    title={`${c.name} (${c.role})`}
                  >
                    {c.initials}
                    <span className="collab-tooltip">
                      {c.name} &bull; {c.role}
                    </span>
                  </div>
                ))}
              </div>
              <div className="collaborators-detail-list">
                {collaboratorsList.map((c, i) => (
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

            {/* 2. Summary */}
            <div
              id={toSectionId('Summary')}
              ref={(el) => {
                sectionRefs.current['Summary'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <div className="section-header-with-action">
                <h3>Summary</h3>
                <button
                  type="button"
                  className="inline-edit-btn"
                  onClick={() => setEditingSummaryMeta((v) => !v)}
                >
                  <Pencil size={13} />
                  <span>{editingSummaryMeta ? 'Cancel' : 'Edit Summary'}</span>
                </button>
              </div>

              {editingSummaryMeta ? (
                <form className="settings-form-card" onSubmit={handleSaveSummaryMeta}>
                  <div className="settings-inputs-grid">
                    <label>
                      <span>Date of Visit / Process</span>
                      <input
                        type="text"
                        placeholder="e.g. 18 Nov 2026"
                        value={dateOfVisitDraft}
                        onChange={(e) => setDateOfVisitDraft(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Job Profile Group</span>
                      <input
                        type="text"
                        placeholder="e.g. Core Engineering 2027"
                        value={jobGroupDraft}
                        onChange={(e) => setJobGroupDraft(e.target.value)}
                      />
                    </label>
                  </div>
                  <label className="withdrawal-toggle-row">
                    <input
                      type="checkbox"
                      checked={flexibleModeDraft}
                      onChange={(e) => setFlexibleModeDraft(e.target.checked)}
                    />
                    <span>Enable Flexible Mode for Job Profile Shortlisting</span>
                  </label>
                  <button type="submit" className="save-settings-btn" disabled={actionBusy}>
                    Save Summary Details
                  </button>
                </form>
              ) : (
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
                      {profile.dateOfVisit ? (
                        <strong>{profile.dateOfVisit}</strong>
                      ) : (
                        <span className="not-updated">&laquo;Not Updated&raquo;</span>
                      )}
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
                    <span className="summary-val">
                      {profile.jobProfileGroup ? (
                        <strong>{profile.jobProfileGroup}</strong>
                      ) : (
                        <button
                          type="button"
                          className="copy-link-btn"
                          onClick={() => setEditingSummaryMeta(true)}
                        >
                          Assign group to this Job Profile
                        </button>
                      )}
                    </span>
                  </div>
                  <div className="summary-row">
                    <span className="summary-key">Share Job Profile</span>
                    <span className="summary-val">
                      <button type="button" className="copy-link-btn" onClick={handleCopyLink}>
                        {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedLink ? 'Copied!' : 'Copy link'}</span>
                      </button>
                    </span>
                  </div>
                  <div className="summary-row">
                    <span className="summary-key">Flexible Mode for Job Profile Shortlisting</span>
                    <span className="summary-val">
                      {profile.flexibleShortlistingMode ? 'Enabled' : 'Disabled'}
                    </span>
                  </div>
                  <div className="summary-row process-status-row">
                    <span className="summary-key">Process Status</span>
                    <div className="summary-val process-stages-column">
                      {stagesList.map((st, idx) => (
                        <div key={st.id || idx} className="process-stage-item">
                          <span>Stage {idx + 1}</span>
                          <CheckCircle2 size={14} className="green-check" />
                          <span className="stage-name">
                            {st.name} ({st.applicantCount ?? 0})
                          </span>
                          <Link
                            to={`/job-profile/${driveId}/applicants?stage=${idx}`}
                            className="stage-shortlist-link"
                          >
                            Shortlist
                          </Link>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 3. Details */}
            <div
              id={toSectionId('Details')}
              ref={(el) => {
                sectionRefs.current['Details'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <h3>Job Details</h3>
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
                  <strong className="detail-value">{profile.joiningPeriod || 'Not specified'}</strong>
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

            {/* 4. Additional Info */}
            <div
              id={toSectionId('Additional Info')}
              ref={(el) => {
                sectionRefs.current['Additional Info'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <h3>Additional Information</h3>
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

            {/* 5. TalentLens */}
            <div
              id={toSectionId('TalentLens')}
              ref={(el) => {
                sectionRefs.current['TalentLens'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <div className="section-header-with-action">
                <h3>TalentLens Profile Match Configuration</h3>
                <button
                  type="button"
                  className="inline-edit-btn"
                  onClick={() => setEditingTalentLens((v) => !v)}
                >
                  <Pencil size={13} />
                  <span>{editingTalentLens ? 'Cancel' : 'Configure'}</span>
                </button>
              </div>

              {editingTalentLens ? (
                <form className="settings-form-card" onSubmit={handleSaveTalentLens}>
                  <label className="withdrawal-toggle-row">
                    <input
                      type="checkbox"
                      checked={tlEnabled}
                      onChange={(e) => setTlEnabled(e.target.checked)}
                    />
                    <span>Enable automated TalentLens profile &amp; resume match scoring</span>
                  </label>
                  <div className="settings-inputs-grid">
                    <label>
                      <span>Min Match Score (%)</span>
                      <input
                        type="number"
                        min="0"
                        max="100"
                        value={tlMinScore}
                        onChange={(e) => setTlMinScore(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Skills Weight</span>
                      <input
                        type="number"
                        min="0"
                        value={tlSkillsWeight}
                        onChange={(e) => setTlSkillsWeight(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>CGPA Weight</span>
                      <input
                        type="number"
                        min="0"
                        value={tlCgpaWeight}
                        onChange={(e) => setTlCgpaWeight(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Academics Weight</span>
                      <input
                        type="number"
                        min="0"
                        value={tlAcademicsWeight}
                        onChange={(e) => setTlAcademicsWeight(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Experience Weight</span>
                      <input
                        type="number"
                        min="0"
                        value={tlExperienceWeight}
                        onChange={(e) => setTlExperienceWeight(e.target.value)}
                      />
                    </label>
                  </div>
                  <button type="submit" className="save-settings-btn" disabled={actionBusy}>
                    Save TalentLens Config
                  </button>
                </form>
              ) : profile.talentLensConfig?.enabled ? (
                <div className="assessment-card">
                  <div className="assessment-header">
                    <strong>Automated Profile Match Scoring</strong>
                    <span className="status-badge status-completed">Enabled</span>
                  </div>
                  <p className="assessment-meta">
                    Minimum Threshold: <strong>{profile.talentLensConfig.minMatchScore}%</strong> &bull; Weights:
                    Skills {profile.talentLensConfig.weights?.skills ?? 45}, CGPA{' '}
                    {profile.talentLensConfig.weights?.cgpa ?? 25}, Academics{' '}
                    {profile.talentLensConfig.weights?.academics ?? 15}, Experience{' '}
                    {profile.talentLensConfig.weights?.experience ?? 15}
                  </p>
                  {profile.talentLensSummary && (
                    <div className="talentlens-metrics-row">
                      <div className="tl-metric">
                        <span>Average Score</span>
                        <strong>{profile.talentLensSummary.averageScore}%</strong>
                      </div>
                      <div className="tl-metric">
                        <span>Qualified (&ge;{profile.talentLensConfig.minMatchScore}%)</span>
                        <strong>
                          {profile.talentLensSummary.qualifiedCount} / {profile.talentLensSummary.totalScored}
                        </strong>
                      </div>
                      <div className="tl-metric">
                        <span>Top Score</span>
                        <strong>{profile.talentLensSummary.topScore}%</strong>
                      </div>
                    </div>
                  )}
                  <Link to={`/job-profile/${driveId}/applicants`} className="status-inline-link">
                    View candidate match scores in Applicants Workspace →
                  </Link>
                </div>
              ) : (
                <div className="empty-state-note">
                  No Profile Match Configuration enabled for this job profile. Click <strong>Configure</strong> to
                  enable automated candidate scoring.
                </div>
              )}
            </div>

            {/* 6. Additional Questions */}
            <div
              id={toSectionId('Additional Questions')}
              ref={(el) => {
                sectionRefs.current['Additional Questions'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <div className="section-header-with-action">
                <h3>Additional Screening Questions</h3>
                <button
                  type="button"
                  className="inline-edit-btn"
                  onClick={() => setAddingQuestion((v) => !v)}
                >
                  <Plus size={13} />
                  <span>{addingQuestion ? 'Cancel' : 'Add Question'}</span>
                </button>
              </div>

              {addingQuestion && (
                <form className="settings-form-card" onSubmit={handleAddQuestion}>
                  <div className="settings-inputs-grid">
                    <label>
                      <span>Question Prompt</span>
                      <input
                        type="text"
                        placeholder="e.g. Are you willing to relocate?"
                        value={newQuestionText}
                        onChange={(e) => setNewQuestionText(e.target.value)}
                      />
                    </label>
                    <label>
                      <span>Response Type</span>
                      <select
                        value={newQuestionType}
                        onChange={(e) => setNewQuestionType(e.target.value)}
                      >
                        <option value="Short Text">Short Text</option>
                        <option value="Yes / No">Yes / No</option>
                        <option value="Number">Number</option>
                      </select>
                    </label>
                  </div>
                  <button type="submit" className="save-settings-btn" disabled={actionBusy}>
                    Save Question
                  </button>
                </form>
              )}

              {questionsList.length > 0 ? (
                <ol className="screening-questions-list">
                  {questionsList.map((q, idx) => (
                    <li key={idx} className="screening-question-item">
                      <span className="question-text">{q.question}</span>
                      <div className="question-right-actions">
                        <span className="question-type-pill">{q.type || 'Short Text'}</span>
                        <button
                          type="button"
                          className="icon-remove-btn"
                          title="Remove question"
                          onClick={() => handleRemoveQuestion(idx)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="empty-state-note">
                  No screening questions configured for this job profile.
                </div>
              )}
            </div>

            {/* 7. Applicable Courses */}
            <div
              id={toSectionId('Applicable Courses')}
              ref={(el) => {
                sectionRefs.current['Applicable Courses'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <h3>Applicable Courses &amp; Departments</h3>
              <div className="courses-tag-container">
                {coursesList.map((course) => (
                  <span key={course} className="course-tag">
                    {course}
                  </span>
                ))}
              </div>
            </div>

            {/* 8. Eligibility */}
            <div
              id={toSectionId('Eligibility')}
              ref={(el) => {
                sectionRefs.current['Eligibility'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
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

            {/* 9. Stages */}
            <div
              id={toSectionId('Stages')}
              ref={(el) => {
                sectionRefs.current['Stages'] = el;
              }}
              className="tab-pane-content hiring-workflow-pane anchor-section"
            >
              <div className="section-header-with-action">
                <h3>Hiring Workflow</h3>
                <button
                  type="button"
                  className="inline-edit-btn"
                  onClick={() => setEditingStages((v) => !v)}
                >
                  <Pencil size={13} />
                  <span>{editingStages ? 'Cancel' : 'Edit Stages'}</span>
                </button>
              </div>

              {editingStages ? (
                <form className="settings-form-card" onSubmit={handleSaveStages}>
                  {stagesDraft.map((st, idx) => (
                    <div key={st.id || idx} className="stage-edit-row">
                      <strong>Stage {idx + 1}: {st.name}</strong>
                      <div className="settings-inputs-grid">
                        <label>
                          <span>Date &amp; Time</span>
                          <input
                            type="text"
                            placeholder="e.g. 20 Nov 2026, 10:00 AM"
                            value={st.dateTime || ''}
                            onChange={(e) => {
                              const copy = [...stagesDraft];
                              copy[idx] = { ...copy[idx], dateTime: e.target.value };
                              setStagesDraft(copy);
                            }}
                          />
                        </label>
                        <label>
                          <span>Venue</span>
                          <input
                            type="text"
                            placeholder="e.g. Auditorium / Online"
                            value={st.venue || ''}
                            onChange={(e) => {
                              const copy = [...stagesDraft];
                              copy[idx] = { ...copy[idx], venue: e.target.value };
                              setStagesDraft(copy);
                            }}
                          />
                        </label>
                        <label>
                          <span>Notes</span>
                          <input
                            type="text"
                            placeholder="Optional instructions"
                            value={st.notes || ''}
                            onChange={(e) => {
                              const copy = [...stagesDraft];
                              copy[idx] = { ...copy[idx], notes: e.target.value };
                              setStagesDraft(copy);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                  <button type="submit" className="save-settings-btn" disabled={actionBusy}>
                    Save Stage Schedule
                  </button>
                </form>
              ) : (
                <div className="workflow-flowchart-container">
                  {stagesList.map((stage, idx, arr) => (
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
                          <span className="workflow-card-title">
                            {stage.name} ({stage.applicantCount ?? 0})
                          </span>
                          {stage.dateTime || stage.venue ? (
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
              )}
            </div>

            {/* 10. Attached Documents */}
            <div
              id={toSectionId('Attached Documents')}
              ref={(el) => {
                sectionRefs.current['Attached Documents'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <h3>Attached Documents</h3>
              {profile?.attachments && profile.attachments.length > 0 ? (
                profile.attachments.map((doc) => (
                  <div className="doc-download-card" key={doc.id}>
                    <FileText size={20} className="doc-icon" />
                    <div className="doc-info">
                      <strong>{doc.fileName}</strong>
                      <span>
                        {(doc.fileSize / 1024).toFixed(1)} KB &bull; Stored in PostgreSQL &bull;{' '}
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
                <div className="empty-state-note">
                  No documents attached to this job profile.
                </div>
              )}
            </div>

            {/* 11. Category */}
            <div
              id={toSectionId('Category')}
              ref={(el) => {
                sectionRefs.current['Category'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <h3>Category &amp; Classification</h3>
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

            {/* 12. Withdrawal Options */}
            <div
              id={toSectionId('Withdrawal Options')}
              ref={(el) => {
                sectionRefs.current['Withdrawal Options'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <h3>Withdrawal Options</h3>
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

            {/* 13. Advanced Options */}
            <div
              id={toSectionId('Advanced Options')}
              ref={(el) => {
                sectionRefs.current['Advanced Options'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <div className="section-header-with-action">
                <h3>Advanced Options</h3>
                <button
                  type="button"
                  className="inline-edit-btn"
                  onClick={() => setShowAdvancedOptions((v) => !v)}
                >
                  {showAdvancedOptions ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  <span>{showAdvancedOptions ? 'Hide Advanced Options' : 'Show Advanced Options'}</span>
                </button>
              </div>
              {showAdvancedOptions && (
                <div className="eligibility-table-card policy-kv-card">
                  <div className="eligibility-row">
                    <span>Offer Policy</span>
                    <strong>
                      {profile.offerPolicy ||
                        'Standard single offer rule applies upon confirmation of selection.'}
                    </strong>
                  </div>
                  <div className="eligibility-row">
                    <span>Flexible Shortlisting Mode</span>
                    <strong>{profile.flexibleShortlistingMode ? 'Enabled' : 'Disabled'}</strong>
                  </div>
                </div>
              )}
            </div>

            {/* 14. Communication Log */}
            <div
              id={toSectionId('Communication Log')}
              ref={(el) => {
                sectionRefs.current['Communication Log'] = el;
              }}
              className="tab-pane-content anchor-section"
            >
              <h3>Communication Log</h3>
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
          </section>

          {/* Right Sidebar Widget */}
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
                      {profile.deadline ? ` Deadline: ${formatDateDisplay(profile.deadline)}.` : ''}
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
                  Applicants &amp; Eligibility Report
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
                  Download Excel Report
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
                Applied ({filteredApplicants.length}
                {normalizedSearch ? ` / ${applicants.length}` : ''})
              </button>
              <button
                type="button"
                className={`applicants-tab-btn ${applicantsTab === 'not_applied' ? 'active' : ''}`}
                onClick={() => setApplicantsTab('not_applied')}
              >
                Eligible (Not Applied) ({filteredNotApplied.length}
                {normalizedSearch ? ` / ${notAppliedStudents.length}` : ''})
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
                          <td className="applicants-name-cell">
                            <Link to={`/students/${a.studentId}`} className="status-inline-link">
                              {a.name}
                            </Link>
                          </td>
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
                        <td className="applicants-name-cell">
                          <Link to={`/students/${s.studentId}`} className="status-inline-link">
                            {s.name}
                          </Link>
                        </td>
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
