import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  getPlacementCycleById,
  getCycleDrives,
  getCycleAbsences,
  downloadCycleAbsencesCsv,
} from '../services/api';
import CreateJobPostModal from '../components/jobs/CreateJobPostModal';
import HelpWidget from '../components/common/HelpWidget';
import './PlacementCycleDetails.css';

const STATUS_OPTIONS = [
  'All',
  'Draft',
  'Submitted',
  'Completed',
  'Open For Applications',
  'Closed For Applications',
  'Applications Published',
  'In Process',
  'Hold',
  'Cancelled',
];

function PlacementCycleDetails() {
  const { cycleId = '2026-27' } = useParams();
  const navigate = useNavigate();

  const [cycle, setCycle] = useState(null);
  const [drives, setDrives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [failedLogos, setFailedLogos] = useState(() => new Set());
  const [absenceModalOpen, setAbsenceModalOpen] = useState(false);
  const [absenceRows, setAbsenceRows] = useState([]);
  const [absenceLoading, setAbsenceLoading] = useState(false);
  const PAGE_SIZE = 15;
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [successNotice, setSuccessNotice] = useState(null);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getPlacementCycleById(cycleId),
      getCycleDrives(cycleId),
    ])
      .then(([cycleData, drivesData]) => {
        if (!cancelled) {
          setCycle(cycleData);
          setDrives(drivesData);
          setError('');
        }
      })
      .catch((err) => {
        console.error(err);
        if (!cancelled) {
          setError('Failed to load placement cycle data.');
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
  }, [cycleId, refreshTick]);

  const filteredDrives = useMemo(() => {
    return drives.filter((drive) => {
      const matchesStatus =
        selectedStatus === 'All' ||
        (selectedStatus === 'Open For Applications' &&
          (drive.status?.toLowerCase().includes('accepting') ||
            drive.status?.toLowerCase().includes('open'))) ||
        drive.status?.toLowerCase() === selectedStatus.toLowerCase();

      const matchesSearch =
        !searchQuery ||
        drive.companyName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        drive.title?.toLowerCase().includes(searchQuery.toLowerCase());

      return matchesStatus && matchesSearch;
    });
  }, [drives, selectedStatus, searchQuery]);

  function handleJobCreated(result) {
    const createdJob = result?.job;
    setSuccessNotice({
      message: result?.message || 'Job post created successfully.',
      jobId: createdJob?.id,
      label: createdJob
        ? `${createdJob.companyName} — ${createdJob.title} (${createdJob.status})`
        : '',
    });
    setSelectedStatus('All');
    setSearchQuery('');
    setLoading(true);
    setRefreshTick((t) => t + 1);
  }

  const totalPages = Math.max(1, Math.ceil(filteredDrives.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedDrives = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredDrives.slice(start, start + PAGE_SIZE);
  }, [filteredDrives, safePage]);

  async function handleDownloadAbsenceReport() {
    try {
      await downloadCycleAbsencesCsv(cycleId);
    } catch (err) {
      console.error(err);
      setError(err.message || 'Failed to download absence report.');
    }
  }

  async function handleOpenAbsenceModal() {
    setAbsenceModalOpen(true);
    setAbsenceLoading(true);
    try {
      const res = await getCycleAbsences(cycleId);
      setAbsenceRows(res?.data?.absences || []);
    } catch (err) {
      setError(err.message || 'Failed to load absence report.');
    } finally {
      setAbsenceLoading(false);
    }
  }

  function renderStatusBadge(status) {
    const s = (status || '').toLowerCase();
    if (s === 'draft') {
      return <span className="status-badge status-draft">Draft</span>;
    }
    if (s.includes('accepting') || s.includes('open')) {
      return (
        <span className="status-badge status-accepting">
          <span className="status-dot"></span> Accepting Applications
        </span>
      );
    }
    if (s.includes('closed')) {
      return <span className="status-badge status-closed">Closed For Applications</span>;
    }
    if (s.includes('completed')) {
      return <span className="status-badge status-completed">Completed</span>;
    }
    if (s.includes('submitted')) {
      return <span className="status-badge status-submitted">Submitted</span>;
    }
    return <span className="status-badge">{status}</span>;
  }

  return (
    <div className="cycle-details-container">
      {/* Top Header with Back Arrow */}
      <div className="cycle-header-bar">
        <Link to="/placement-statistics" className="cycle-back-title">
          <ChevronLeft size={20} />
          <span>{cycle?.title || 'CMRIT campus Placement Cycle 2026-27'}</span>
        </Link>
      </div>

      <div className="cycle-details-layout">
        {/* Left Subpanel */}
        <aside className="cycle-left-sidebar">
          <div className="cycle-sidebar-calendar-box">
            <CalendarDays size={32} strokeWidth={1.5} />
          </div>

          <div className="cycle-sidebar-dates">
            {cycle?.shortDateRange || 'Mar 2026 - Jun 2027'}
          </div>

          <div className="cycle-sidebar-divider" />

          <div className="cycle-sidebar-links-heading">Important Links</div>
          <ul className="cycle-sidebar-links-list">
            <li>
              <Link to={`/placement-cycle/${cycleId}/report?tab=all`}>
                List of Students Enrolled
              </Link>
            </li>
            <li>
              <Link to={`/placement-cycle/${cycleId}/report?tab=placed`}>
                List of Students Placed
              </Link>
            </li>
            <li>
              <Link to={`/placement-cycle/${cycleId}/report?tab=not_placed`}>
                List of Students Not Placed
              </Link>
            </li>
            <li>
              <button
                type="button"
                className="cycle-download-link-btn"
                onClick={handleOpenAbsenceModal}
              >
                View Absence Report
              </button>
            </li>
            <li>
              <button
                type="button"
                className="cycle-download-link-btn"
                onClick={handleDownloadAbsenceReport}
              >
                Download Absence Report
              </button>
            </li>
          </ul>
        </aside>

        {/* Right Main Table Area */}
        <main className="cycle-main-content">
          {/* Top Filter/Search Row + Create Job Post CTA */}
          <div className="cycle-top-controls-row">
            <div className="cycle-filter-toolbar">
              <div className="cycle-status-dropdown-group">
                <span className="filter-label">Status</span>
                <select
                  value={selectedStatus}
                  onChange={(e) => {
                    setSelectedStatus(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="cycle-status-select"
                  aria-label="Filter job posts by status"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="cycle-search-box">
                <Search size={16} className="cycle-search-icon" />
                <span className="search-prefix">Search</span>
                <input
                  type="text"
                  placeholder="Start typing..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="cycle-search-input"
                  aria-label="Search companies or job profiles"
                />
              </div>
            </div>

            {/* TODO: Restrict Create Job Post visibility to ADMIN role once Student Details auth is integrated. */}
            <button
              type="button"
              className="create-job-post-btn"
              onClick={() => setCreateModalOpen(true)}
            >
              <Plus size={16} strokeWidth={2.25} />
              <span>Create Job Post</span>
            </button>
          </div>

          {/* Success Notification Banner */}
          {successNotice && (
            <div className="cycle-success-banner" role="status">
              <div className="cycle-success-left">
                <CheckCircle2 size={17} />
                <div>
                  <strong>{successNotice.message}</strong>
                  {successNotice.label && (
                    <span className="cycle-success-sub"> — {successNotice.label}</span>
                  )}
                </div>
              </div>
              <div className="cycle-success-actions">
                {successNotice.jobId && (
                  <Link
                    to={`/job-profile/${successNotice.jobId}`}
                    className="cycle-success-view-link"
                  >
                    View Job Profile →
                  </Link>
                )}
                <button
                  type="button"
                  className="cycle-success-dismiss"
                  onClick={() => setSuccessNotice(null)}
                  aria-label="Dismiss notification"
                >
                  <X size={15} />
                </button>
              </div>
            </div>
          )}

          {/* Department Info Alert Banner */}
          <div className="cycle-info-alert">
            Only job profiles belonging to your department are displayed below. For further assistance, please contact the account admin.
          </div>

          {error && <div className="api-error-banner">{error}</div>}

          {/* Table */}
          <div className="cycle-table-wrapper">
            <table className="cycle-jobs-table">
              <thead>
                <tr>
                  <th className="th-company">Company</th>
                  <th className="th-profile">Profile</th>
                  <th className="th-calendar">
                    <CalendarDays size={16} />
                  </th>
                  <th className="th-status">Status</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="td-empty">
                      Loading companies and profiles...
                    </td>
                  </tr>
                ) : filteredDrives.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="td-empty">
                      No matching job profiles found.
                    </td>
                  </tr>
                ) : (
                  paginatedDrives.map((drive) => (
                    <tr
                      key={drive.id}
                      onClick={() => navigate(`/job-profile/${drive.id}`)}
                      className="cycle-table-row"
                    >
                      <td className="td-company">
                        <div className="company-cell">
                          {drive.companyLogoUrl && !failedLogos.has(drive.id) ? (
                            <img
                              src={drive.companyLogoUrl}
                              alt={drive.companyName}
                              className="company-logo-img-sm"
                              onError={() =>
                                setFailedLogos((prev) => new Set(prev).add(drive.id))
                              }
                            />
                          ) : (
                            <span className="company-logo-pill">
                              {drive.companyName?.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          <span className="company-name">{drive.companyName}</span>
                        </div>
                      </td>
                      <td className="td-profile">{drive.title}</td>
                      <td className="td-calendar">
                        <CalendarDays size={16} className="row-calendar-icon" />
                      </td>
                      <td className="td-status">{renderStatusBadge(drive.status)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {!loading && filteredDrives.length > 0 && (
              <div className="cycle-pagination-bar">
                <span className="pagination-summary">
                  Showing Page {safePage} of {totalPages} ({filteredDrives.length} records)
                </span>
                <div className="pagination-buttons">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  >
                    &lt;
                  </button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      className={pageNum === safePage ? 'active' : ''}
                      onClick={() => setCurrentPage(pageNum)}
                    >
                      {pageNum}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  >
                    &gt;
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      <CreateJobPostModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        cycleId={cycle?.id || cycleId}
        cycleTitle={cycle?.title}
        onCreated={handleJobCreated}
      />

      {absenceModalOpen && (
        <div
          className="absence-modal-backdrop"
          onClick={() => setAbsenceModalOpen(false)}
        >
          <div className="absence-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="absence-modal-header">
              <div>
                <h3>Absence Report</h3>
                <p>{cycle?.title || cycleId}</p>
              </div>
              <div className="absence-modal-actions">
                <button
                  type="button"
                  className="absence-export-btn"
                  onClick={handleDownloadAbsenceReport}
                >
                  Download CSV
                </button>
                <button
                  type="button"
                  className="absence-close-btn"
                  onClick={() => setAbsenceModalOpen(false)}
                  aria-label="Close"
                >
                  ×
                </button>
              </div>
            </div>
            <div className="absence-modal-body">
              {absenceLoading ? (
                <p className="absence-muted">Loading absence records...</p>
              ) : absenceRows.length === 0 ? (
                <p className="absence-muted">No absences recorded for this placement cycle yet.</p>
              ) : (
                <table className="absence-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>USN</th>
                      <th>Company</th>
                      <th>Drive</th>
                      <th>Stage</th>
                      <th>Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {absenceRows.map((row) => (
                      <tr key={row.id}>
                        <td>{row.studentName}</td>
                        <td>{row.usn}</td>
                        <td>{row.company}</td>
                        <td>{row.driveTitle}</td>
                        <td>{row.stage}</td>
                        <td>{row.reason}</td>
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

export default PlacementCycleDetails;
