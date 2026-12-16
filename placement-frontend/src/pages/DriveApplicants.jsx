import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronLeft, Download, Search, CheckSquare, UserX, ChevronDown } from 'lucide-react';
import {
  getPlacementDriveById,
  bulkUpdateDriveApplications,
  recordDriveAbsence,
} from '../services/api';
import { downloadApplicantReport } from '../utils/applicantReportExport';
import './DriveApplicants.css';

function DriveApplicants() {
  const { driveId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'not_applied' ? 'not_applied' : 'applied';
  const initialStage = searchParams.get('stage') || '';

  const [drive, setDrive] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState(initialTab);

  // Filters
  const [search, setSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('All');
  const [minCgpa, setMinCgpa] = useState('');
  const [minTenth, setMinTenth] = useState('');
  const [minTwelfth, setMinTwelfth] = useState('');
  const [batchFilter, setBatchFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [genderFilter, setGenderFilter] = useState('All');
  const [placementFilter, setPlacementFilter] = useState('All');
  const [blockedFilter, setBlockedFilter] = useState('All');
  const [minTrainingAttendance, setMinTrainingAttendance] = useState('');
  const [minClassroomAttendance, setMinClassroomAttendance] = useState('');
  const [minMatchScore, setMinMatchScore] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [stageFilter, setStageFilter] = useState(initialStage);
  const [sortBy, setSortBy] = useState('default');

  // Bulk selection & Actions dropdown
  const [selectedAppIds, setSelectedAppIds] = useState(new Set());
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadDrive = useCallback(() => {
    setLoading(true);
    setError('');
    return getPlacementDriveById(driveId)
      .then((data) => {
        setDrive(data);
        setSelectedAppIds(new Set());
      })
      .catch((err) => {
        setError(err.message || 'Unable to load drive applicants.');
      })
      .finally(() => setLoading(false));
  }, [driveId]);

  useEffect(() => {
    loadDrive();
  }, [loadDrive]);

  const applicants = useMemo(() => drive?.applicants || [], [drive]);
  const notApplied = useMemo(() => drive?.notAppliedStudents || [], [drive]);
  const stats = drive?.applicationStats || {};
  const talentLensEnabled = Boolean(drive?.talentLensConfig?.enabled);
  const talentLensMin = drive?.talentLensConfig?.minMatchScore ?? 50;

  const filterOptions = useMemo(() => {
    const allRows = [...applicants, ...notApplied];
    const branches = Array.from(new Set(allRows.map((r) => r.branch).filter((b) => b && b !== '-'))).sort();
    const batches = Array.from(new Set(allRows.map((r) => r.batch).filter((b) => b && b !== '-'))).sort();
    const categories = Array.from(new Set(allRows.map((r) => r.category).filter(Boolean))).sort();
    const genders = Array.from(new Set(allRows.map((r) => r.gender).filter(Boolean))).sort();
    return { branches, batches, categories, genders };
  }, [applicants, notApplied]);

  const applyCommonFilters = useCallback(
    (rows, isAppliedList) => {
      const q = search.trim().toLowerCase();
      const cgpaThreshold = minCgpa !== '' ? Number(minCgpa) : null;
      const tenthThreshold = minTenth !== '' ? Number(minTenth) : null;
      const twelfthThreshold = minTwelfth !== '' ? Number(minTwelfth) : null;
      const trainingThreshold = minTrainingAttendance !== '' ? Number(minTrainingAttendance) : null;
      const classroomThreshold = minClassroomAttendance !== '' ? Number(minClassroomAttendance) : null;
      const matchThreshold = minMatchScore !== '' ? Number(minMatchScore) : null;

      let result = rows.filter((row) => {
        if (q) {
          const matchesSearch =
            String(row.name || '').toLowerCase().includes(q) ||
            String(row.usn || '').toLowerCase().includes(q);
          if (!matchesSearch) return false;
        }
        if (departmentFilter !== 'All' && row.branch !== departmentFilter) return false;
        if (batchFilter !== 'All' && String(row.batch) !== String(batchFilter)) return false;
        if (categoryFilter !== 'All' && row.category !== categoryFilter) return false;
        if (genderFilter !== 'All' && row.gender !== genderFilter) return false;
        if (placementFilter === 'Placed' && !row.isPlaced) return false;
        if (placementFilter === 'Not Placed' && row.isPlaced) return false;
        if (blockedFilter === 'Blocked' && !row.isBlocked) return false;
        if (blockedFilter === 'Active' && row.isBlocked) return false;

        if (cgpaThreshold !== null && !Number.isNaN(cgpaThreshold)) {
          if (typeof row.cgpa !== 'number' || row.cgpa < cgpaThreshold) return false;
        }
        if (tenthThreshold !== null && !Number.isNaN(tenthThreshold)) {
          if (typeof row.tenthPercentage !== 'number' || row.tenthPercentage < tenthThreshold) return false;
        }
        if (twelfthThreshold !== null && !Number.isNaN(twelfthThreshold)) {
          if (typeof row.twelfthPercentage !== 'number' || row.twelfthPercentage < twelfthThreshold) return false;
        }
        if (trainingThreshold !== null && !Number.isNaN(trainingThreshold)) {
          if (typeof row.trainingAttendance !== 'number' || row.trainingAttendance < trainingThreshold) return false;
        }
        if (classroomThreshold !== null && !Number.isNaN(classroomThreshold)) {
          if (typeof row.classroomAttendance !== 'number' || row.classroomAttendance < classroomThreshold) return false;
        }
        if (matchThreshold !== null && !Number.isNaN(matchThreshold)) {
          if (typeof row.matchScore !== 'number' || row.matchScore < matchThreshold) return false;
        }

        if (isAppliedList) {
          if (statusFilter !== 'All' && row.status !== statusFilter) return false;
          if (stageFilter !== '' && String(row.currentStage ?? 0) !== String(stageFilter)) return false;
        }
        return true;
      });

      if (sortBy === 'name') {
        result = [...result].sort((a, b) => String(a.name).localeCompare(String(b.name)));
      } else if (sortBy === 'cgpa_desc') {
        result = [...result].sort((a, b) => (Number(b.cgpa) || 0) - (Number(a.cgpa) || 0));
      } else if (sortBy === 'match_desc') {
        result = [...result].sort((a, b) => (Number(b.matchScore) || 0) - (Number(a.matchScore) || 0));
      } else if (sortBy === 'applied_desc' && isAppliedList) {
        result = [...result].sort(
          (a, b) => new Date(b.appliedAt || 0).getTime() - new Date(a.appliedAt || 0).getTime()
        );
      }

      return result;
    },
    [
      search,
      departmentFilter,
      batchFilter,
      categoryFilter,
      genderFilter,
      placementFilter,
      blockedFilter,
      minCgpa,
      minTenth,
      minTwelfth,
      minTrainingAttendance,
      minClassroomAttendance,
      minMatchScore,
      statusFilter,
      stageFilter,
      sortBy,
    ]
  );

  const filteredApplicants = useMemo(() => applyCommonFilters(applicants, true), [applyCommonFilters, applicants]);
  const filteredNotApplied = useMemo(() => applyCommonFilters(notApplied, false), [applyCommonFilters, notApplied]);

  function toggleSelectAll() {
    if (selectedAppIds.size === filteredApplicants.length && filteredApplicants.length > 0) {
      setSelectedAppIds(new Set());
    } else {
      setSelectedAppIds(new Set(filteredApplicants.map((a) => a.applicationId)));
    }
  }

  function toggleRow(appId) {
    setSelectedAppIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) next.delete(appId);
      else next.add(appId);
      return next;
    });
  }

  async function handleBulkAction(action) {
    if (selectedAppIds.size === 0 || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await bulkUpdateDriveApplications(driveId, {
        applicationIds: Array.from(selectedAppIds),
        action,
      });
      setNotice(`Updated ${res?.data?.updatedCount ?? selectedAppIds.size} application(s) (${action}).`);
      await loadDrive();
    } catch (err) {
      setError(err.message || 'Bulk update failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkAbsent(studentId, studentName) {
    const reason = window.prompt(`Enter absence reason for ${studentName}:`, 'Absent for drive stage');
    if (reason === null) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await recordDriveAbsence(driveId, {
        studentId,
        stage: stageFilter ? `Stage ${stageFilter}` : 'General',
        status: 'ABSENT',
        reason: reason.trim() || 'Absent',
      });
      setNotice(`Recorded absence for ${studentName}.`);
    } catch (err) {
      setError(err.message || 'Failed to record absence.');
    } finally {
      setBusy(false);
    }
  }

  function handleExportCsv() {
    const rows = activeTab === 'applied' ? filteredApplicants : filteredNotApplied;
    const safeCompany = (drive?.company?.name || 'company').replace(/[^a-z0-9]+/gi, '_');
    const safeTitle = (drive?.title || 'drive').replace(/[^a-z0-9]+/gi, '_');
    const cycleTitle = drive?.cycle?.title || 'Campus Placement';
    downloadApplicantReport(rows, {
      title: `LIST OF APPLICANTS FOR ${drive?.title || 'JOB PROFILE'} AT ${drive?.company?.name || 'COMPANY'} ${cycleTitle}`,
      filename: `${safeCompany}_${safeTitle}_${activeTab}_applicant_report.xls`,
    });
  }

  function clearFilters() {
    setSearch('');
    setDepartmentFilter('All');
    setMinCgpa('');
    setMinTenth('');
    setMinTwelfth('');
    setMinTrainingAttendance('');
    setMinClassroomAttendance('');
    setMinMatchScore('');
    setBatchFilter('All');
    setCategoryFilter('All');
    setGenderFilter('All');
    setPlacementFilter('All');
    setBlockedFilter('All');
    setStatusFilter('All');
    setStageFilter('');
    setSortBy('default');
  }

  async function handleBulkMarkAbsent() {
    if (selectedAppIds.size === 0 || busy) return;
    const reason = window.prompt('Enter absence reason for selected applicants:', 'Absent for drive stage');
    if (reason === null) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const selectedRows = applicants.filter((a) => selectedAppIds.has(a.applicationId));
      for (const row of selectedRows) {
        await recordDriveAbsence(driveId, {
          studentId: row.studentId,
          stage: stageFilter ? `Stage ${stageFilter}` : 'General',
          status: 'ABSENT',
          reason: reason.trim() || 'Absent',
        });
      }
      setNotice(`Recorded absence for ${selectedRows.length} student(s).`);
      setActionsMenuOpen(false);
    } catch (err) {
      setError(err.message || 'Failed to record absences.');
    } finally {
      setBusy(false);
    }
  }

  if (loading && !drive) {
    return <div className="applicants-page-loading">Loading applicants workspace...</div>;
  }

  return (
    <div className="applicants-workspace">
      <div className="applicants-topbar">
        <div>
          <Link to={`/job-profile/${driveId}`} className="applicants-back-link">
            <ChevronLeft size={16} />
            <span>Back to {drive?.title || 'Job Profile'}</span>
          </Link>
          <h1 className="applicants-page-title">
            Applicants for {drive?.title || 'Job Profile'}
          </h1>
          <p className="applicants-page-subtitle">
            {drive?.company?.name || 'Company'} &bull; Eligible: {stats.totalEligible ?? 0} &bull;
            Applied: {stats.totalApplied ?? applicants.length} &bull; Eligible (Not Applied):{' '}
            {stats.totalNotApplied ?? notApplied.length}
          </p>
        </div>

        <div className="applicants-top-actions">
          <div className="actions-dropdown-wrap">
            <button
              type="button"
              className="applicants-btn-secondary"
              onClick={() => setActionsMenuOpen((v) => !v)}
            >
              <span>Actions</span>
              <ChevronDown size={14} />
            </button>
            {actionsMenuOpen && (
              <div className="actions-dropdown-menu">
                <button
                  type="button"
                  disabled={selectedAppIds.size === 0 || busy}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    handleBulkAction('SHORTLIST');
                  }}
                >
                  Shortlist Selected ({selectedAppIds.size})
                </button>
                <button
                  type="button"
                  disabled={selectedAppIds.size === 0 || busy}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    handleBulkAction('PROMOTE_STAGE');
                  }}
                >
                  Promote Stage ({selectedAppIds.size})
                </button>
                <button
                  type="button"
                  disabled={selectedAppIds.size === 0 || busy}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    handleBulkAction('SELECT');
                  }}
                >
                  Select (Create Offer) ({selectedAppIds.size})
                </button>
                <button
                  type="button"
                  disabled={selectedAppIds.size === 0 || busy}
                  onClick={() => {
                    setActionsMenuOpen(false);
                    handleBulkAction('REJECT');
                  }}
                >
                  Reject Selected ({selectedAppIds.size})
                </button>
                <button
                  type="button"
                  disabled={selectedAppIds.size === 0 || busy}
                  onClick={handleBulkMarkAbsent}
                >
                  Mark Absent ({selectedAppIds.size})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActionsMenuOpen(false);
                    handleExportCsv();
                  }}
                >
                  Export Filtered Excel
                </button>
              </div>
            )}
          </div>
          <button type="button" className="applicants-btn-secondary" onClick={handleExportCsv}>
            <Download size={15} />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {error && <div className="api-error-banner">{error}</div>}
      {notice && <div className="applicants-notice-banner">{notice}</div>}

      <div className="applicants-grid">
        <aside className="applicants-filter-panel">
          <div className="filter-panel-header">
            <span>Filters</span>
            <button type="button" className="filter-reset-btn" onClick={clearFilters}>
              Reset
            </button>
          </div>

          <label className="filter-field">
            <span>Department / Branch</span>
            <select value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)}>
              <option value="All">All</option>
              {filterOptions.branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>Min CGPA</span>
            <input
              type="number"
              step="0.1"
              min="0"
              max="10"
              placeholder="e.g. 7.0"
              value={minCgpa}
              onChange={(e) => setMinCgpa(e.target.value)}
            />
          </label>

          <label className="filter-field">
            <span>Min Class X %</span>
            <input
              type="number"
              min="0"
              max="100"
              placeholder="e.g. 60"
              value={minTenth}
              onChange={(e) => setMinTenth(e.target.value)}
            />
          </label>

          <label className="filter-field">
            <span>Min Class XII %</span>
            <input
              type="number"
              min="0"
              max="100"
              placeholder="e.g. 60"
              value={minTwelfth}
              onChange={(e) => setMinTwelfth(e.target.value)}
            />
          </label>

          <label className="filter-field">
            <span>Batch</span>
            <select value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
              <option value="All">All</option>
              {filterOptions.batches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>Student Category</span>
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="All">All</option>
              {filterOptions.categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>Gender</span>
            <select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)}>
              <option value="All">All</option>
              {filterOptions.genders.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>

          <label className="filter-field">
            <span>Placement Status</span>
            <select value={placementFilter} onChange={(e) => setPlacementFilter(e.target.value)}>
              <option value="All">All</option>
              <option value="Placed">Placed</option>
              <option value="Not Placed">Not Placed</option>
            </select>
          </label>

          <label className="filter-field">
            <span>Attendance in Training (%)</span>
            <input
              type="number"
              min="0"
              max="100"
              placeholder="e.g. 75"
              value={minTrainingAttendance}
              onChange={(e) => setMinTrainingAttendance(e.target.value)}
            />
          </label>

          <label className="filter-field">
            <span>Attendance in Classroom (%)</span>
            <input
              type="number"
              min="0"
              max="100"
              placeholder="e.g. 75"
              value={minClassroomAttendance}
              onChange={(e) => setMinClassroomAttendance(e.target.value)}
            />
          </label>

          <label className="filter-field">
            <span>Blocked Status</span>
            <select value={blockedFilter} onChange={(e) => setBlockedFilter(e.target.value)}>
              <option value="All">All</option>
              <option value="Active">Active (Not Blocked)</option>
              <option value="Blocked">Blocked</option>
            </select>
          </label>

          {talentLensEnabled && (
            <label className="filter-field">
              <span>Min Match Score (%)</span>
              <input
                type="number"
                min="0"
                max="100"
                placeholder={`e.g. ${talentLensMin}`}
                value={minMatchScore}
                onChange={(e) => setMinMatchScore(e.target.value)}
              />
            </label>
          )}
        </aside>

        <main className="applicants-main-panel">
          <div className="applicants-toolbar">
            <div className="applicants-tabs-inline">
              <button
                type="button"
                className={`applicants-view-tab ${activeTab === 'applied' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('applied');
                  setSearchParams({ tab: 'applied' });
                }}
              >
                Applied ({filteredApplicants.length})
              </button>
              <button
                type="button"
                className={`applicants-view-tab ${activeTab === 'not_applied' ? 'active' : ''}`}
                onClick={() => {
                  setActiveTab('not_applied');
                  setSearchParams({ tab: 'not_applied' });
                }}
              >
                Eligible (Not Applied) ({filteredNotApplied.length})
              </button>
            </div>

            <div className="applicants-controls">
              <div className="applicants-search-wrap">
                <Search size={14} />
                <input
                  type="search"
                  placeholder="Search name or roll number..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>

              {activeTab === 'applied' && (
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="All">All statuses</option>
                  <option value="APPLIED">APPLIED</option>
                  <option value="IN_REVIEW">IN_REVIEW</option>
                  <option value="SHORTLISTED">SHORTLISTED</option>
                  <option value="SELECTED">SELECTED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              )}

              <select value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="default">Default order</option>
                <option value="name">Name (A-Z)</option>
                <option value="cgpa_desc">CGPA (High-Low)</option>
                {talentLensEnabled && <option value="match_desc">Match Score (High-Low)</option>}
                {activeTab === 'applied' && <option value="applied_desc">Newest Applied</option>}
              </select>
            </div>
          </div>

          {activeTab === 'applied' && selectedAppIds.size > 0 && (
            <div className="applicants-bulk-bar">
              <span>
                <CheckSquare size={15} /> {selectedAppIds.size} selected
              </span>
              <div className="bulk-actions-row">
                <button type="button" disabled={busy} onClick={() => handleBulkAction('SHORTLIST')}>
                  Shortlist
                </button>
                <button type="button" disabled={busy} onClick={() => handleBulkAction('PROMOTE_STAGE')}>
                  Promote Stage
                </button>
                <button type="button" disabled={busy} onClick={() => handleBulkAction('SELECT')}>
                  Select (Offer)
                </button>
                <button
                  type="button"
                  className="danger"
                  disabled={busy}
                  onClick={() => handleBulkAction('REJECT')}
                >
                  Reject
                </button>
              </div>
            </div>
          )}

          <div className="applicants-table-card">
            {activeTab === 'applied' ? (
              filteredApplicants.length === 0 ? (
                <div className="applicants-empty-state">No applications match the selected filters.</div>
              ) : (
                <table className="applicants-data-table">
                  <thead>
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          checked={
                            filteredApplicants.length > 0 &&
                            selectedAppIds.size === filteredApplicants.length
                          }
                          onChange={toggleSelectAll}
                        />
                      </th>
                      <th>Name</th>
                      <th>USN</th>
                      <th>Branch</th>
                      <th>Batch</th>
                      <th>CGPA</th>
                      {talentLensEnabled && <th>Match Score</th>}
                      <th>Stage</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredApplicants.map((a) => (
                      <tr key={a.applicationId}>
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedAppIds.has(a.applicationId)}
                            onChange={() => toggleRow(a.applicationId)}
                          />
                        </td>
                        <td>
                          <Link to={`/students/${a.studentId}`} className="student-drill-link">
                            {a.name}
                          </Link>
                        </td>
                        <td>{a.usn}</td>
                        <td>{a.branch}</td>
                        <td>{a.batch ?? '-'}</td>
                        <td>{a.cgpa ?? '-'}</td>
                        {talentLensEnabled && (
                          <td>
                            <span
                              className={`match-score-pill ${
                                (a.matchScore ?? 0) >= 75
                                  ? 'match-high'
                                  : (a.matchScore ?? 0) >= talentLensMin
                                    ? 'match-ok'
                                    : 'match-low'
                              }`}
                              title={`Matched: ${(a.matchedSkills || []).join(', ') || 'None'} | Missing: ${(a.missingSkills || []).join(', ') || 'None'}`}
                            >
                              {a.matchScore ?? 0}%
                            </span>
                          </td>
                        )}
                        <td>Stage {a.currentStage ?? 0}</td>
                        <td>
                          <span className={`app-status-pill status-${String(a.status || '').toLowerCase()}`}>
                            {a.status}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="row-absence-btn"
                            title="Record absence"
                            onClick={() => handleMarkAbsent(a.studentId, a.name)}
                          >
                            <UserX size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )
            ) : filteredNotApplied.length === 0 ? (
              <div className="applicants-empty-state">
                No eligible non-applicant students match the selected filters.
              </div>
            ) : (
              <table className="applicants-data-table">
                <thead>
                    <tr>
                      <th>Name</th>
                      <th>USN</th>
                      <th>Branch</th>
                      <th>Batch</th>
                      <th>CGPA</th>
                      {talentLensEnabled && <th>Match Score</th>}
                      <th>Placed</th>
                    </tr>
                </thead>
                <tbody>
                  {filteredNotApplied.map((s) => (
                    <tr key={s.studentId}>
                      <td>
                        <Link to={`/students/${s.studentId}`} className="student-drill-link">
                          {s.name}
                        </Link>
                      </td>
                      <td>{s.usn}</td>
                      <td>{s.branch}</td>
                      <td>{s.batch ?? '-'}</td>
                      <td>{s.cgpa ?? '-'}</td>
                      {talentLensEnabled && (
                        <td>
                          <span
                            className={`match-score-pill ${
                              (s.matchScore ?? 0) >= 75
                                ? 'match-high'
                                : (s.matchScore ?? 0) >= talentLensMin
                                  ? 'match-ok'
                                  : 'match-low'
                            }`}
                            title={`Matched: ${(s.matchedSkills || []).join(', ') || 'None'} | Missing: ${(s.missingSkills || []).join(', ') || 'None'}`}
                          >
                            {s.matchScore ?? 0}%
                          </span>
                        </td>
                      )}
                      <td>{s.isPlaced ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default DriveApplicants;
