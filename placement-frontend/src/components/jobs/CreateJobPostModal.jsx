import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Plus,
  Send,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { createJobPost, extractJobFromPdf } from '../../services/api';
import './CreateJobPostModal.css';

const MAX_PDF_BYTES = 10 * 1024 * 1024;

const DEFAULT_COURSE_OPTIONS = [
  'B.E. Computer Science & Engineering (CSE)',
  'B.E. Information Science & Engineering (ISE)',
  'B.E. Electronics & Communication Engineering (ECE)',
  'B.E. Electrical & Electronics Engineering (EEE)',
  'B.E. Artificial Intelligence & Machine Learning (AIML)',
  'B.E. Artificial Intelligence & Data Science (AI/DS)',
  'B.E. Mechanical Engineering (ME)',
  'B.E. Civil Engineering',
  'M.Tech',
  'MCA',
  'MBA',
];

const EMPLOYMENT_TYPES = [
  'Full Time',
  'Internship',
  'Internship + Full Time',
  'Contract',
];

const WORK_MODES = ['On-site', 'Hybrid', 'Remote'];

const STAGE_TYPES = [
  { value: 'application', label: 'Application / Registration' },
  { value: 'ppt', label: 'Pre-Placement Talk' },
  { value: 'test', label: 'Online / Written Test' },
  { value: 'group_discussion', label: 'Group Discussion' },
  { value: 'technical_interview', label: 'Technical Interview' },
  { value: 'hr_interview', label: 'HR Interview' },
  { value: 'offer', label: 'Offer / Final Selection' },
  { value: 'other', label: 'Other' },
];

const PLACEMENT_TIERS = [
  'Super Dream',
  'Tier 1 (Dream Company)',
  'Tier 2',
  'Tier 3',
  'Core',
  'Internship',
];

function createEmptyForm() {
  return {
    companyName: '',
    title: '',
    jobFunction: '',
    jobType: '',
    workMode: '',
    location: '',
    ctcRange: '',
    packageLPA: '',
    joiningPeriod: '',
    bondAgreement: '',
    companyProfile: '',
    roleDescription: '',
    requiredSkills: [],
    perksAndBenefits: '',
    applicableCourses: [],
    eligibleBatch: '',
    minCGPA: '',
    tenthPercentage: '',
    twelfthPercentage: '',
    allowedBacklogs: '',
    screeningQuestions: [],
    stages: [],
    placementTier: '',
    industryDomain: '',
    offerPolicy: '',
    withdrawalPolicy: '',
    applicationStartDate: '',
    deadline: '',
    status: 'Draft',
  };
}

function validatePdfFile(file) {
  if (!file) return 'Please select a PDF file.';
  const isPdfMime = file.type === 'application/pdf';
  const isPdfExt = file.name.toLowerCase().endsWith('.pdf');
  if (!isPdfMime && !isPdfExt) {
    return 'Only PDF documents (.pdf) are supported. Please choose a PDF file.';
  }
  if (file.type && file.type !== 'application/pdf') {
    return 'Invalid file type detected. Only PDF files (application/pdf) are allowed.';
  }
  if (file.size > MAX_PDF_BYTES) {
    return 'This PDF exceeds the 10 MB size limit. Please upload a smaller file.';
  }
  if (file.size === 0) {
    return 'The selected PDF file appears to be empty.';
  }
  return '';
}

function formatFileSize(bytes) {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function FieldLabel({ htmlFor, label, required, needsReview }) {
  return (
    <div className="cjp-label-row">
      <label htmlFor={htmlFor} className="cjp-label">
        {label}
        {required && <span className="cjp-required-star">*</span>}
      </label>
      {needsReview && (
        <span className="cjp-needs-review-badge" title="Could not be reliably extracted from PDF">
          Needs review
        </span>
      )}
    </div>
  );
}

function CreateJobPostModal({ isOpen, onClose, cycleId, cycleTitle, onCreated }) {
  const fileInputRef = useRef(null);
  const replaceFileInputRef = useRef(null);
  const bodyRef = useRef(null);

  const [step, setStep] = useState(1); // 1: Upload & Extract, 2: Review & Edit
  const [attachedFile, setAttachedFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractionInfo, setExtractionInfo] = useState(null);
  const [fieldMeta, setFieldMeta] = useState({});
  const [reviewedFields, setReviewedFields] = useState({});
  const [form, setForm] = useState(createEmptyForm);
  const [skillInput, setSkillInput] = useState('');
  const [customCourseInput, setCustomCourseInput] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submittingMode, setSubmittingMode] = useState(''); // 'draft' | 'publish' | ''

  const remainingReviewCount = useMemo(() => {
    return Object.keys(fieldMeta).filter(
      (key) => fieldMeta[key]?.needsReview && !reviewedFields[key]
    ).length;
  }, [fieldMeta, reviewedFields]);

  if (!isOpen) return null;

  function resetAndClose() {
    if (extracting || submittingMode) return;
    setStep(1);
    setAttachedFile(null);
    setDragActive(false);
    setUploadError('');
    setExtractionInfo(null);
    setFieldMeta({});
    setReviewedFields({});
    setForm(createEmptyForm());
    setSkillInput('');
    setCustomCourseInput('');
    setFieldErrors({});
    setSubmitError('');
    onClose();
  }

  function isFieldNeedsReview(key) {
    if (reviewedFields[key]) return false;
    return Boolean(fieldMeta[key]?.needsReview);
  }

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setReviewedFields((prev) => ({ ...prev, [key]: true }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  function handleSelectPdf(file) {
    setUploadError('');
    const err = validatePdfFile(file);
    if (err) {
      setUploadError(err);
      return;
    }
    setAttachedFile(file);
    setExtractionInfo(null);
  }

  function handleDrop(e) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      handleSelectPdf(file);
    }
  }

  async function handleExtractPdf() {
    if (!attachedFile) {
      setUploadError('Please choose a PDF file first, or skip to enter details manually.');
      return;
    }

    setUploadError('');
    setExtracting(true);
    try {
      const response = await extractJobFromPdf(attachedFile);
      setExtractionInfo({
        ...response.extraction,
        sourceFileName: response.file?.fileName || attachedFile.name,
      });
      setForm({
        ...createEmptyForm(),
        ...(response.draft || {}),
      });
      setFieldMeta(response.fieldMeta || {});
      setReviewedFields({});
      setFieldErrors({});

      // If text was extracted, proceed smoothly to Review & Edit.
      // If scanned/empty, stay on Step 1 with the warning and a clear "Continue Manually" button.
      if (!response.extraction?.isScannedOrEmpty) {
        setStep(2);
      }
    } catch (err) {
      setUploadError(
        err.message || 'Unable to extract text from this PDF. You can continue manually.'
      );
    } finally {
      setExtracting(false);
    }
  }

  function handleContinueManually() {
    setUploadError('');
    setStep(2);
  }

  function handleReplaceAttachedFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validatePdfFile(file);
    if (err) {
      setSubmitError(err);
      return;
    }
    setSubmitError('');
    setAttachedFile(file);
  }

  function handleAddSkill() {
    const items = skillInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length === 0) return;
    const merged = Array.from(new Set([...form.requiredSkills, ...items]));
    updateField('requiredSkills', merged);
    setSkillInput('');
  }

  function handleRemoveSkill(skill) {
    updateField(
      'requiredSkills',
      form.requiredSkills.filter((s) => s !== skill)
    );
  }

  function handleToggleCourse(courseLabel) {
    const exists = form.applicableCourses.includes(courseLabel);
    const next = exists
      ? form.applicableCourses.filter((c) => c !== courseLabel)
      : [...form.applicableCourses, courseLabel];
    updateField('applicableCourses', next);
  }

  function handleAddCustomCourse() {
    const trimmed = customCourseInput.trim();
    if (!trimmed) return;
    if (!form.applicableCourses.includes(trimmed)) {
      updateField('applicableCourses', [...form.applicableCourses, trimmed]);
    }
    setCustomCourseInput('');
  }

  function handleAddStage() {
    const nextStage = {
      id: `stage-${Date.now()}`,
      name: '',
      type: 'technical_interview',
      dateTime: '',
      venue: '',
      notes: '',
    };
    updateField('stages', [...form.stages, nextStage]);
  }

  function handleUpdateStage(index, key, value) {
    const next = form.stages.map((st, idx) =>
      idx === index ? { ...st, [key]: value } : st
    );
    updateField('stages', next);
  }

  function handleRemoveStage(index) {
    updateField(
      'stages',
      form.stages.filter((_, idx) => idx !== index)
    );
  }

  function handleAddQuestion() {
    updateField('screeningQuestions', [
      ...form.screeningQuestions,
      { question: '', type: 'Yes/No', required: true },
    ]);
  }

  function handleUpdateQuestion(index, key, value) {
    const next = form.screeningQuestions.map((q, idx) =>
      idx === index ? { ...q, [key]: value } : q
    );
    updateField('screeningQuestions', next);
  }

  function handleRemoveQuestion(index) {
    updateField(
      'screeningQuestions',
      form.screeningQuestions.filter((_, idx) => idx !== index)
    );
  }

  function validateFormForStatus(targetStatus) {
    const errors = {};
    const isPublishing = targetStatus === 'Accepting Applications';

    if (!form.companyName.trim()) {
      errors.companyName = 'Company name is required.';
    }
    if (!form.title.trim()) {
      errors.title = 'Job designation / title is required.';
    }

    if (form.minCGPA !== '' && (Number(form.minCGPA) < 0 || Number(form.minCGPA) > 10)) {
      errors.minCGPA = 'Minimum CGPA must be between 0 and 10.';
    }
    if (
      form.tenthPercentage !== '' &&
      (Number(form.tenthPercentage) < 0 || Number(form.tenthPercentage) > 100)
    ) {
      errors.tenthPercentage = 'Class 10 percentage must be between 0 and 100.';
    }
    if (
      form.twelfthPercentage !== '' &&
      (Number(form.twelfthPercentage) < 0 || Number(form.twelfthPercentage) > 100)
    ) {
      errors.twelfthPercentage = 'Class 12 / diploma percentage must be between 0 and 100.';
    }
    if (form.allowedBacklogs !== '' && Number(form.allowedBacklogs) < 0) {
      errors.allowedBacklogs = 'Allowed backlogs cannot be negative.';
    }
    if (
      form.applicationStartDate &&
      form.deadline &&
      new Date(form.deadline) < new Date(form.applicationStartDate)
    ) {
      errors.deadline = 'Deadline must be on or after the start date.';
    }

    if (isPublishing) {
      if (!form.jobType.trim()) errors.jobType = 'Employment type is required to publish.';
      if (!form.location.trim()) errors.location = 'Location(s) are required to publish.';
      if (!form.ctcRange.trim() && (!form.packageLPA || Number(form.packageLPA) <= 0)) {
        errors.ctcRange = 'CTC / package range is required to publish.';
      }
      if (form.minCGPA === '') errors.minCGPA = 'Minimum CGPA is required to publish.';
      if (!form.deadline) errors.deadline = 'Application deadline is required to publish.';
      if (form.applicableCourses.length === 0) {
        errors.applicableCourses = 'Select at least one applicable department or course.';
      }
      if (!form.eligibleBatch.trim()) {
        errors.eligibleBatch = 'Eligible passing batch is required to publish.';
      }
    }

    return errors;
  }

  async function handleSave(targetStatus) {
    setSubmitError('');
    const validationErrors = validateFormForStatus(targetStatus);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setSubmitError(
        targetStatus === 'Accepting Applications'
          ? 'Please complete the required fields highlighted below before publishing.'
          : 'Please fix the highlighted fields before saving.'
      );
      bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    const mode = targetStatus === 'Accepting Applications' ? 'publish' : 'draft';
    setSubmittingMode(mode);

    try {
      const payload = {
        ...form,
        cycleId,
        status: targetStatus,
        extractionMeta: extractionInfo
          ? {
              sourceFileName: extractionInfo.sourceFileName,
              extractor: extractionInfo.extractor,
              pageCount: extractionInfo.pageCount,
              isScannedOrEmpty: extractionInfo.isScannedOrEmpty,
            }
          : null,
      };

      const result = await createJobPost(payload, attachedFile);
      onCreated(result);
      resetAndClose();
    } catch (err) {
      if (err.fieldErrors) {
        setFieldErrors(err.fieldErrors);
      }
      setSubmitError(err.message || 'Failed to save job post.');
      bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSubmittingMode('');
    }
  }

  return (
    <div
      className="cjp-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cjp-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="cjp-modal">
        {/* Header + Stepper */}
        <div className="cjp-header">
          <div>
            <h2 id="cjp-modal-title">Create Job Post</h2>
            <p className="cjp-subtitle">
              Target cycle: <strong>{cycleTitle || cycleId}</strong>
            </p>
          </div>
          <button
            type="button"
            className="cjp-close-btn"
            onClick={resetAndClose}
            aria-label="Close Create Job Post modal"
            disabled={extracting || Boolean(submittingMode)}
          >
            <X size={20} />
          </button>
        </div>

        <div className="cjp-stepper" aria-label="Job creation steps">
          <div className={`cjp-step ${step === 1 ? 'active' : 'completed'}`}>
            <span className="cjp-step-num">{step > 1 ? <CheckCircle2 size={15} /> : '1'}</span>
            <span>Upload &amp; Extract</span>
          </div>
          <div className="cjp-step-line" />
          <div className={`cjp-step ${step === 2 ? 'active' : ''}`}>
            <span className="cjp-step-num">2</span>
            <span>Review &amp; Edit</span>
          </div>
          <div className="cjp-step-line" />
          <div className="cjp-step">
            <span className="cjp-step-num">3</span>
            <span>Save / Publish</span>
          </div>
        </div>

        {/* Body */}
        <div className="cjp-body" ref={bodyRef}>
          {/* STEP 1: Upload & Extract */}
          {step === 1 && (
            <div className="cjp-step1-container">
              <div className="cjp-step1-intro">
                <h3>Upload Job Description PDF</h3>
                <p>
                  Upload the company recruitment brief or job description PDF (up to 10 MB). We will
                  attach the original PDF to the job post and automatically prefill structured fields
                  for your review.
                </p>
              </div>

              {uploadError && (
                <div className="cjp-alert cjp-alert-error" role="alert">
                  <AlertCircle size={16} />
                  <span>{uploadError}</span>
                </div>
              )}

              {extractionInfo?.isScannedOrEmpty && (
                <div className="cjp-alert cjp-alert-warning" role="status">
                  <AlertTriangle size={18} />
                  <div className="cjp-alert-content">
                    <strong>Scanned or non-text PDF detected</strong>
                    <p>{extractionInfo.warning}</p>
                    <button
                      type="button"
                      className="cjp-inline-action-btn"
                      onClick={handleContinueManually}
                    >
                      Continue Manually with Attached PDF <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              )}

              <div
                className={`cjp-dropzone ${dragActive ? 'drag-active' : ''} ${
                  attachedFile ? 'has-file' : ''
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                onClick={() => !extracting && fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !extracting) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                aria-label="Upload PDF file"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="cjp-hidden-input"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) handleSelectPdf(file);
                  }}
                />

                {extracting ? (
                  <div className="cjp-dropzone-loading">
                    <Loader2 size={32} className="cjp-spin" />
                    <strong>Extracting job details from PDF...</strong>
                    <span>Reading text and mapping company, CTC, eligibility, and hiring stages</span>
                  </div>
                ) : attachedFile ? (
                  <div className="cjp-file-selected" onClick={(e) => e.stopPropagation()}>
                    <div className="cjp-file-icon-box">
                      <FileText size={26} />
                    </div>
                    <div className="cjp-file-meta">
                      <strong>{attachedFile.name}</strong>
                      <span>{formatFileSize(attachedFile.size)} • PDF Document</span>
                    </div>
                    <button
                      type="button"
                      className="cjp-file-remove"
                      onClick={() => {
                        setAttachedFile(null);
                        setExtractionInfo(null);
                        setUploadError('');
                      }}
                      aria-label="Remove selected PDF"
                    >
                      <Trash2 size={15} />
                      <span>Remove</span>
                    </button>
                  </div>
                ) : (
                  <div className="cjp-dropzone-empty">
                    <div className="cjp-upload-circle">
                      <Upload size={24} />
                    </div>
                    <strong>Drag and drop a PDF here, or click to browse</strong>
                    <span>PDF files only • Maximum file size 10 MB</span>
                  </div>
                )}
              </div>

              <div className="cjp-step1-actions">
                <button
                  type="button"
                  className="cjp-btn-ghost"
                  onClick={handleContinueManually}
                  disabled={extracting}
                >
                  Skip PDF &amp; Enter Manually
                </button>

                <button
                  type="button"
                  className="cjp-btn-primary"
                  onClick={handleExtractPdf}
                  disabled={!attachedFile || extracting}
                >
                  {extracting ? (
                    <>
                      <Loader2 size={15} className="cjp-spin" />
                      <span>Extracting...</span>
                    </>
                  ) : (
                    <>
                      <span>Extract details from PDF</span>
                      <ArrowRight size={15} />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Review & Edit */}
          {step === 2 && (
            <div className="cjp-form-container">
              {extractionInfo && (
                <div
                  className={`cjp-alert ${
                    extractionInfo.isScannedOrEmpty ? 'cjp-alert-warning' : 'cjp-alert-info'
                  }`}
                >
                  {extractionInfo.isScannedOrEmpty ? (
                    <AlertTriangle size={16} />
                  ) : (
                    <CheckCircle2 size={16} />
                  )}
                  <div className="cjp-alert-content">
                    {extractionInfo.isScannedOrEmpty ? (
                      <span>
                        Manual entry mode — <strong>{extractionInfo.sourceFileName}</strong> is
                        attached, and all fields are ready for editing.
                      </span>
                    ) : (
                      <span>
                        Extracted from <strong>{extractionInfo.sourceFileName}</strong> (
                        {extractionInfo.pageCount} page
                        {extractionInfo.pageCount === 1 ? '' : 's'}):{' '}
                        <strong>{extractionInfo.detectedCount}</strong> fields detected,{' '}
                        <strong>{remainingReviewCount}</strong> field
                        {remainingReviewCount === 1 ? '' : 's'} marked <em>Needs review</em>.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {submitError && (
                <div className="cjp-alert cjp-alert-error" role="alert">
                  <AlertCircle size={16} />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Section 1: Basic Job & Company Details */}
              <section className="cjp-section-card">
                <h3 className="cjp-section-title">1. Company &amp; Role Basics</h3>
                <div className="cjp-grid-2">
                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-companyName"
                      label="Company Name"
                      required
                      needsReview={isFieldNeedsReview('companyName')}
                    />
                    <input
                      id="cjp-companyName"
                      type="text"
                      value={form.companyName}
                      onChange={(e) => updateField('companyName', e.target.value)}
                      placeholder="e.g., NovaTech Solutions"
                      className={
                        fieldErrors.companyName
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('companyName')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                      aria-invalid={Boolean(fieldErrors.companyName)}
                    />
                    {fieldErrors.companyName && (
                      <span className="cjp-field-error">{fieldErrors.companyName}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-title"
                      label="Job Designation / Title"
                      required
                      needsReview={isFieldNeedsReview('title')}
                    />
                    <input
                      id="cjp-title"
                      type="text"
                      value={form.title}
                      onChange={(e) => updateField('title', e.target.value)}
                      placeholder="e.g., Software Engineer"
                      className={
                        fieldErrors.title
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('title')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                      aria-invalid={Boolean(fieldErrors.title)}
                    />
                    {fieldErrors.title && (
                      <span className="cjp-field-error">{fieldErrors.title}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-jobFunction"
                      label="Job Function"
                      needsReview={isFieldNeedsReview('jobFunction')}
                    />
                    <input
                      id="cjp-jobFunction"
                      type="text"
                      value={form.jobFunction}
                      onChange={(e) => updateField('jobFunction', e.target.value)}
                      placeholder="e.g., Engineering & Technology"
                      className={
                        isFieldNeedsReview('jobFunction') ? 'cjp-input needs-review' : 'cjp-input'
                      }
                    />
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-jobType"
                      label="Employment Type"
                      required
                      needsReview={isFieldNeedsReview('jobType')}
                    />
                    <select
                      id="cjp-jobType"
                      value={form.jobType}
                      onChange={(e) => updateField('jobType', e.target.value)}
                      className={
                        fieldErrors.jobType
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('jobType')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                      aria-invalid={Boolean(fieldErrors.jobType)}
                    >
                      <option value="">Select employment type</option>
                      {EMPLOYMENT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                      {form.jobType && !EMPLOYMENT_TYPES.includes(form.jobType) && (
                        <option value={form.jobType}>{form.jobType}</option>
                      )}
                    </select>
                    {fieldErrors.jobType && (
                      <span className="cjp-field-error">{fieldErrors.jobType}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-workMode"
                      label="Work Mode"
                      needsReview={isFieldNeedsReview('workMode')}
                    />
                    <select
                      id="cjp-workMode"
                      value={form.workMode}
                      onChange={(e) => updateField('workMode', e.target.value)}
                      className={
                        isFieldNeedsReview('workMode') ? 'cjp-input needs-review' : 'cjp-input'
                      }
                    >
                      <option value="">Select work mode</option>
                      {WORK_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                      {form.workMode && !WORK_MODES.includes(form.workMode) && (
                        <option value={form.workMode}>{form.workMode}</option>
                      )}
                    </select>
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-location"
                      label="Locations"
                      required
                      needsReview={isFieldNeedsReview('location')}
                    />
                    <input
                      id="cjp-location"
                      type="text"
                      value={form.location}
                      onChange={(e) => updateField('location', e.target.value)}
                      placeholder="e.g., Bengaluru, Pune, Hyderabad"
                      className={
                        fieldErrors.location
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('location')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                      aria-invalid={Boolean(fieldErrors.location)}
                    />
                    {fieldErrors.location && (
                      <span className="cjp-field-error">{fieldErrors.location}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-ctcRange"
                      label="CTC / Package Range"
                      required
                      needsReview={isFieldNeedsReview('ctcRange')}
                    />
                    <input
                      id="cjp-ctcRange"
                      type="text"
                      value={form.ctcRange}
                      onChange={(e) => updateField('ctcRange', e.target.value)}
                      placeholder="e.g., ₹ 8 - 12 LPA"
                      className={
                        fieldErrors.ctcRange
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('ctcRange')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                      aria-invalid={Boolean(fieldErrors.ctcRange)}
                    />
                    {fieldErrors.ctcRange && (
                      <span className="cjp-field-error">{fieldErrors.ctcRange}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-packageLPA"
                      label="Numeric Package (LPA)"
                      needsReview={isFieldNeedsReview('packageLPA')}
                    />
                    <input
                      id="cjp-packageLPA"
                      type="number"
                      step="0.1"
                      min="0"
                      value={form.packageLPA}
                      onChange={(e) => updateField('packageLPA', e.target.value)}
                      placeholder="e.g., 10.0"
                      className={
                        fieldErrors.packageLPA
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('packageLPA')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.packageLPA && (
                      <span className="cjp-field-error">{fieldErrors.packageLPA}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-joiningPeriod"
                      label="Joining Period"
                      needsReview={isFieldNeedsReview('joiningPeriod')}
                    />
                    <input
                      id="cjp-joiningPeriod"
                      type="text"
                      value={form.joiningPeriod}
                      onChange={(e) => updateField('joiningPeriod', e.target.value)}
                      placeholder="e.g., June – July 2027"
                      className={
                        isFieldNeedsReview('joiningPeriod') ? 'cjp-input needs-review' : 'cjp-input'
                      }
                    />
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-bondAgreement"
                      label="Bond / Service Agreement"
                      needsReview={isFieldNeedsReview('bondAgreement')}
                    />
                    <input
                      id="cjp-bondAgreement"
                      type="text"
                      value={form.bondAgreement}
                      onChange={(e) => updateField('bondAgreement', e.target.value)}
                      placeholder="e.g., None or 1 Year Service Agreement"
                      className={
                        isFieldNeedsReview('bondAgreement') ? 'cjp-input needs-review' : 'cjp-input'
                      }
                    />
                  </div>
                </div>
              </section>

              {/* Section 2: Company Profile, Role Description, Skills & Perks */}
              <section className="cjp-section-card">
                <h3 className="cjp-section-title">2. Company Profile, Role &amp; Skills</h3>
                <div className="cjp-stack">
                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-companyProfile"
                      label="Company Profile"
                      needsReview={isFieldNeedsReview('companyProfile')}
                    />
                    <textarea
                      id="cjp-companyProfile"
                      rows={3}
                      value={form.companyProfile}
                      onChange={(e) => updateField('companyProfile', e.target.value)}
                      placeholder="Overview of the company, products, and footprint..."
                      className={
                        isFieldNeedsReview('companyProfile')
                          ? 'cjp-textarea needs-review'
                          : 'cjp-textarea'
                      }
                    />
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-roleDescription"
                      label="Role Description & Responsibilities"
                      needsReview={isFieldNeedsReview('roleDescription')}
                    />
                    <textarea
                      id="cjp-roleDescription"
                      rows={4}
                      value={form.roleDescription}
                      onChange={(e) => updateField('roleDescription', e.target.value)}
                      placeholder="Key responsibilities, team context, and expectations..."
                      className={
                        isFieldNeedsReview('roleDescription')
                          ? 'cjp-textarea needs-review'
                          : 'cjp-textarea'
                      }
                    />
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-skillInput"
                      label="Required Skills"
                      needsReview={isFieldNeedsReview('requiredSkills')}
                    />
                    <div className="cjp-inline-add-row">
                      <input
                        id="cjp-skillInput"
                        type="text"
                        value={skillInput}
                        onChange={(e) => setSkillInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSkill();
                          }
                        }}
                        placeholder="Add skills separated by commas (e.g., Java, SQL, React)"
                        className={
                          isFieldNeedsReview('requiredSkills')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                        }
                      />
                      <button
                        type="button"
                        className="cjp-btn-outline-sm"
                        onClick={handleAddSkill}
                      >
                        <Plus size={14} /> Add
                      </button>
                    </div>
                    {form.requiredSkills.length > 0 && (
                      <div className="cjp-chip-list">
                        {form.requiredSkills.map((skill) => (
                          <span key={skill} className="cjp-chip">
                            {skill}
                            <button
                              type="button"
                              onClick={() => handleRemoveSkill(skill)}
                              aria-label={`Remove skill ${skill}`}
                            >
                              <X size={12} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-perksAndBenefits"
                      label="Perks & Benefits"
                      needsReview={isFieldNeedsReview('perksAndBenefits')}
                    />
                    <textarea
                      id="cjp-perksAndBenefits"
                      rows={3}
                      value={form.perksAndBenefits}
                      onChange={(e) => updateField('perksAndBenefits', e.target.value)}
                      placeholder="Medical insurance, relocation support, learning allowances..."
                      className={
                        isFieldNeedsReview('perksAndBenefits')
                          ? 'cjp-textarea needs-review'
                          : 'cjp-textarea'
                      }
                    />
                  </div>
                </div>
              </section>

              {/* Section 3: Eligibility & Applicable Courses */}
              <section className="cjp-section-card">
                <h3 className="cjp-section-title">3. Eligibility &amp; Applicable Departments</h3>

                <div className="cjp-field cjp-mb-16">
                  <FieldLabel
                    htmlFor="cjp-customCourse"
                    label="Applicable Departments / Courses"
                    required
                    needsReview={isFieldNeedsReview('applicableCourses')}
                  />
                  <div className="cjp-course-pills">
                    {Array.from(new Set([...DEFAULT_COURSE_OPTIONS, ...form.applicableCourses])).map(
                      (course) => {
                        const selected = form.applicableCourses.includes(course);
                        return (
                          <button
                            key={course}
                            type="button"
                            className={`cjp-course-pill ${selected ? 'selected' : ''}`}
                            onClick={() => handleToggleCourse(course)}
                            aria-pressed={selected}
                          >
                            {course}
                          </button>
                        );
                      }
                    )}
                  </div>
                  <div className="cjp-inline-add-row cjp-mt-8">
                    <input
                      id="cjp-customCourse"
                      type="text"
                      value={customCourseInput}
                      onChange={(e) => setCustomCourseInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomCourse();
                        }
                      }}
                      placeholder="Add another department or course..."
                      className="cjp-input"
                    />
                    <button
                      type="button"
                      className="cjp-btn-outline-sm"
                      onClick={handleAddCustomCourse}
                    >
                      <Plus size={14} /> Add
                    </button>
                  </div>
                  {fieldErrors.applicableCourses && (
                    <span className="cjp-field-error">{fieldErrors.applicableCourses}</span>
                  )}
                </div>

                <div className="cjp-grid-3">
                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-eligibleBatch"
                      label="Eligible Passing Batch"
                      required
                      needsReview={isFieldNeedsReview('eligibleBatch')}
                    />
                    <input
                      id="cjp-eligibleBatch"
                      type="text"
                      value={form.eligibleBatch}
                      onChange={(e) => updateField('eligibleBatch', e.target.value)}
                      placeholder="e.g., 2027"
                      className={
                        fieldErrors.eligibleBatch
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('eligibleBatch')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.eligibleBatch && (
                      <span className="cjp-field-error">{fieldErrors.eligibleBatch}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-minCGPA"
                      label="Minimum CGPA"
                      required
                      needsReview={isFieldNeedsReview('minCGPA')}
                    />
                    <input
                      id="cjp-minCGPA"
                      type="number"
                      step="0.05"
                      min="0"
                      max="10"
                      value={form.minCGPA}
                      onChange={(e) => updateField('minCGPA', e.target.value)}
                      placeholder="e.g., 7.0"
                      className={
                        fieldErrors.minCGPA
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('minCGPA')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.minCGPA && (
                      <span className="cjp-field-error">{fieldErrors.minCGPA}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-allowedBacklogs"
                      label="Allowed Standing Backlogs"
                      needsReview={isFieldNeedsReview('allowedBacklogs')}
                    />
                    <input
                      id="cjp-allowedBacklogs"
                      type="number"
                      min="0"
                      step="1"
                      value={form.allowedBacklogs}
                      onChange={(e) => updateField('allowedBacklogs', e.target.value)}
                      placeholder="e.g., 0"
                      className={
                        fieldErrors.allowedBacklogs
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('allowedBacklogs')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.allowedBacklogs && (
                      <span className="cjp-field-error">{fieldErrors.allowedBacklogs}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-tenthPercentage"
                      label="Class 10 Percentage (%)"
                      needsReview={isFieldNeedsReview('tenthPercentage')}
                    />
                    <input
                      id="cjp-tenthPercentage"
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={form.tenthPercentage}
                      onChange={(e) => updateField('tenthPercentage', e.target.value)}
                      placeholder="e.g., 60"
                      className={
                        fieldErrors.tenthPercentage
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('tenthPercentage')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.tenthPercentage && (
                      <span className="cjp-field-error">{fieldErrors.tenthPercentage}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-twelfthPercentage"
                      label="Class 12 / Diploma Percentage (%)"
                      needsReview={isFieldNeedsReview('twelfthPercentage')}
                    />
                    <input
                      id="cjp-twelfthPercentage"
                      type="number"
                      step="0.1"
                      min="0"
                      max="100"
                      value={form.twelfthPercentage}
                      onChange={(e) => updateField('twelfthPercentage', e.target.value)}
                      placeholder="e.g., 60"
                      className={
                        fieldErrors.twelfthPercentage
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('twelfthPercentage')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.twelfthPercentage && (
                      <span className="cjp-field-error">{fieldErrors.twelfthPercentage}</span>
                    )}
                  </div>
                </div>
              </section>

              {/* Section 4: Hiring Stages */}
              <section className="cjp-section-card">
                <div className="cjp-section-head-row">
                  <div className="cjp-label-row">
                    <h3 className="cjp-section-title cjp-m-0">4. Hiring Stages</h3>
                    {isFieldNeedsReview('stages') && (
                      <span className="cjp-needs-review-badge">Needs review</span>
                    )}
                  </div>
                  <button type="button" className="cjp-btn-outline-sm" onClick={handleAddStage}>
                    <Plus size={14} /> Add Stage
                  </button>
                </div>

                {form.stages.length === 0 ? (
                  <p className="cjp-empty-note">
                    No hiring stages added yet. Click &ldquo;Add Stage&rdquo; to configure online
                    tests, technical interviews, HR rounds, schedules, and venues.
                  </p>
                ) : (
                  <div className="cjp-dynamic-list">
                    {form.stages.map((stage, idx) => (
                      <div key={stage.id || idx} className="cjp-dynamic-card">
                        <div className="cjp-dynamic-card-header">
                          <span className="cjp-stage-badge">Stage {idx + 1}</span>
                          <button
                            type="button"
                            className="cjp-icon-danger"
                            onClick={() => handleRemoveStage(idx)}
                            aria-label={`Remove stage ${idx + 1}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="cjp-grid-2">
                          <div className="cjp-field">
                            <label htmlFor={`cjp-stage-name-${idx}`} className="cjp-label">
                              Stage Name
                            </label>
                            <input
                              id={`cjp-stage-name-${idx}`}
                              type="text"
                              value={stage.name}
                              onChange={(e) => handleUpdateStage(idx, 'name', e.target.value)}
                              placeholder="e.g., Online Assessment"
                              className="cjp-input"
                            />
                          </div>

                          <div className="cjp-field">
                            <label htmlFor={`cjp-stage-type-${idx}`} className="cjp-label">
                              Stage Type
                            </label>
                            <select
                              id={`cjp-stage-type-${idx}`}
                              value={stage.type}
                              onChange={(e) => handleUpdateStage(idx, 'type', e.target.value)}
                              className="cjp-input"
                            >
                              {STAGE_TYPES.map((st) => (
                                <option key={st.value} value={st.value}>
                                  {st.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="cjp-field">
                            <label htmlFor={`cjp-stage-dt-${idx}`} className="cjp-label">
                              Date / Time
                            </label>
                            <input
                              id={`cjp-stage-dt-${idx}`}
                              type="text"
                              value={stage.dateTime || ''}
                              onChange={(e) => handleUpdateStage(idx, 'dateTime', e.target.value)}
                              placeholder="e.g., 18 Dec 2026, 10:00 AM"
                              className="cjp-input"
                            />
                          </div>

                          <div className="cjp-field">
                            <label htmlFor={`cjp-stage-venue-${idx}`} className="cjp-label">
                              Venue
                            </label>
                            <input
                              id={`cjp-stage-venue-${idx}`}
                              type="text"
                              value={stage.venue || ''}
                              onChange={(e) => handleUpdateStage(idx, 'venue', e.target.value)}
                              placeholder="e.g., Computer Labs 1–4 / Online"
                              className="cjp-input"
                            />
                          </div>
                        </div>

                        <div className="cjp-field cjp-mt-8">
                          <label htmlFor={`cjp-stage-notes-${idx}`} className="cjp-label">
                            Notes
                          </label>
                          <input
                            id={`cjp-stage-notes-${idx}`}
                            type="text"
                            value={stage.notes || ''}
                            onChange={(e) => handleUpdateStage(idx, 'notes', e.target.value)}
                            placeholder="Duration, syllabus, or instructions..."
                            className="cjp-input"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Section 5: Screening Questions */}
              <section className="cjp-section-card">
                <div className="cjp-section-head-row">
                  <div className="cjp-label-row">
                    <h3 className="cjp-section-title cjp-m-0">5. Screening Questions</h3>
                    {isFieldNeedsReview('screeningQuestions') && (
                      <span className="cjp-needs-review-badge">Needs review</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="cjp-btn-outline-sm"
                    onClick={handleAddQuestion}
                  >
                    <Plus size={14} /> Add Question
                  </button>
                </div>

                {form.screeningQuestions.length === 0 ? (
                  <p className="cjp-empty-note">
                    No screening questions added yet. Add optional questions students must answer
                    when applying.
                  </p>
                ) : (
                  <div className="cjp-dynamic-list">
                    {form.screeningQuestions.map((q, idx) => (
                      <div key={idx} className="cjp-question-row">
                        <input
                          type="text"
                          aria-label={`Screening question ${idx + 1}`}
                          value={q.question}
                          onChange={(e) => handleUpdateQuestion(idx, 'question', e.target.value)}
                          placeholder="e.g., Are you willing to relocate?"
                          className="cjp-input"
                        />
                        <select
                          aria-label={`Question ${idx + 1} answer type`}
                          value={q.type || 'Yes/No'}
                          onChange={(e) => handleUpdateQuestion(idx, 'type', e.target.value)}
                          className="cjp-input cjp-q-type"
                        >
                          <option value="Yes/No">Yes / No</option>
                          <option value="Short Text">Short Text</option>
                        </select>
                        <button
                          type="button"
                          className="cjp-icon-danger"
                          onClick={() => handleRemoveQuestion(idx)}
                          aria-label={`Remove screening question ${idx + 1}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Section 6: Policies, Category, Schedule & Status */}
              <section className="cjp-section-card">
                <h3 className="cjp-section-title">6. Classification, Policies &amp; Schedule</h3>
                <div className="cjp-grid-2">
                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-placementTier"
                      label="Placement Tier"
                      needsReview={isFieldNeedsReview('placementTier')}
                    />
                    <select
                      id="cjp-placementTier"
                      value={form.placementTier}
                      onChange={(e) => updateField('placementTier', e.target.value)}
                      className={
                        isFieldNeedsReview('placementTier') ? 'cjp-input needs-review' : 'cjp-input'
                      }
                    >
                      <option value="">Select placement tier</option>
                      {PLACEMENT_TIERS.map((tier) => (
                        <option key={tier} value={tier}>
                          {tier}
                        </option>
                      ))}
                      {form.placementTier && !PLACEMENT_TIERS.includes(form.placementTier) && (
                        <option value={form.placementTier}>{form.placementTier}</option>
                      )}
                    </select>
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-industryDomain"
                      label="Industry Domain"
                      needsReview={isFieldNeedsReview('industryDomain')}
                    />
                    <input
                      id="cjp-industryDomain"
                      type="text"
                      value={form.industryDomain}
                      onChange={(e) => updateField('industryDomain', e.target.value)}
                      placeholder="e.g., FinTech, Cloud Services, BFSI"
                      className={
                        isFieldNeedsReview('industryDomain')
                          ? 'cjp-input needs-review'
                          : 'cjp-input'
                      }
                    />
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-applicationStartDate"
                      label="Application Start Date"
                      needsReview={isFieldNeedsReview('applicationStartDate')}
                    />
                    <input
                      id="cjp-applicationStartDate"
                      type="date"
                      value={form.applicationStartDate}
                      onChange={(e) => updateField('applicationStartDate', e.target.value)}
                      className={
                        fieldErrors.applicationStartDate
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('applicationStartDate')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.applicationStartDate && (
                      <span className="cjp-field-error">{fieldErrors.applicationStartDate}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-deadline"
                      label="Application Deadline"
                      required
                      needsReview={isFieldNeedsReview('deadline')}
                    />
                    <input
                      id="cjp-deadline"
                      type="date"
                      value={form.deadline}
                      onChange={(e) => updateField('deadline', e.target.value)}
                      className={
                        fieldErrors.deadline
                          ? 'cjp-input has-error'
                          : isFieldNeedsReview('deadline')
                            ? 'cjp-input needs-review'
                            : 'cjp-input'
                      }
                    />
                    {fieldErrors.deadline && (
                      <span className="cjp-field-error">{fieldErrors.deadline}</span>
                    )}
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-offerPolicy"
                      label="Offer Policy"
                      needsReview={isFieldNeedsReview('offerPolicy')}
                    />
                    <textarea
                      id="cjp-offerPolicy"
                      rows={2}
                      value={form.offerPolicy}
                      onChange={(e) => updateField('offerPolicy', e.target.value)}
                      placeholder="e.g., Standard single offer policy; dream upgrade rules apply"
                      className={
                        isFieldNeedsReview('offerPolicy')
                          ? 'cjp-textarea needs-review'
                          : 'cjp-textarea'
                      }
                    />
                  </div>

                  <div className="cjp-field">
                    <FieldLabel
                      htmlFor="cjp-withdrawalPolicy"
                      label="Withdrawal Policy"
                      needsReview={isFieldNeedsReview('withdrawalPolicy')}
                    />
                    <textarea
                      id="cjp-withdrawalPolicy"
                      rows={2}
                      value={form.withdrawalPolicy}
                      onChange={(e) => updateField('withdrawalPolicy', e.target.value)}
                      placeholder="e.g., Students may withdraw before online test shortlist is published"
                      className={
                        isFieldNeedsReview('withdrawalPolicy')
                          ? 'cjp-textarea needs-review'
                          : 'cjp-textarea'
                      }
                    />
                  </div>

                  <div className="cjp-field">
                    <FieldLabel htmlFor="cjp-status" label="Initial Status" />
                    <select
                      id="cjp-status"
                      value={form.status}
                      onChange={(e) => updateField('status', e.target.value)}
                      className="cjp-input"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Accepting Applications">Accepting Applications</option>
                    </select>
                  </div>
                </div>
              </section>

              {/* Section 7: Attached PDF Document */}
              <section className="cjp-section-card">
                <div className="cjp-section-head-row">
                  <h3 className="cjp-section-title cjp-m-0">7. Attached PDF / Document</h3>
                  <button
                    type="button"
                    className="cjp-btn-outline-sm"
                    onClick={() => replaceFileInputRef.current?.click()}
                  >
                    <Upload size={14} /> {attachedFile ? 'Replace PDF' : 'Attach PDF'}
                  </button>
                  <input
                    ref={replaceFileInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="cjp-hidden-input"
                    onChange={handleReplaceAttachedFile}
                  />
                </div>

                {attachedFile ? (
                  <div className="cjp-attached-doc-row">
                    <div className="cjp-attached-doc-left">
                      <FileText size={18} className="cjp-doc-blue-icon" />
                      <div>
                        <strong>{attachedFile.name}</strong>
                        <span>
                          {formatFileSize(attachedFile.size)} • Will be saved as an attached
                          document
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="cjp-icon-danger"
                      onClick={() => setAttachedFile(null)}
                      aria-label="Remove attached PDF"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ) : (
                  <p className="cjp-empty-note">
                    No PDF attached. You can attach a recruitment brief PDF (max 10 MB) or save
                    without one.
                  </p>
                )}
              </section>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="cjp-footer">
          <div className="cjp-footer-left">
            {step === 2 && (
              <button
                type="button"
                className="cjp-btn-ghost"
                onClick={() => setStep(1)}
                disabled={Boolean(submittingMode)}
              >
                <ArrowLeft size={14} /> Back to PDF Upload
              </button>
            )}
          </div>

          <div className="cjp-footer-right">
            <button
              type="button"
              className="cjp-btn-secondary"
              onClick={resetAndClose}
              disabled={extracting || Boolean(submittingMode)}
            >
              Cancel
            </button>

            {step === 2 && (
              <>
                <button
                  type="button"
                  className="cjp-btn-draft"
                  onClick={() => handleSave('Draft')}
                  disabled={Boolean(submittingMode)}
                >
                  {submittingMode === 'draft' ? (
                    <Loader2 size={15} className="cjp-spin" />
                  ) : (
                    <Save size={15} />
                  )}
                  <span>{submittingMode === 'draft' ? 'Saving Draft...' : 'Save as Draft'}</span>
                </button>

                <button
                  type="button"
                  className="cjp-btn-primary"
                  onClick={() => handleSave('Accepting Applications')}
                  disabled={Boolean(submittingMode)}
                >
                  {submittingMode === 'publish' ? (
                    <Loader2 size={15} className="cjp-spin" />
                  ) : (
                    <Send size={15} />
                  )}
                  <span>
                    {submittingMode === 'publish' ? 'Publishing...' : 'Publish Job Post'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default CreateJobPostModal;
