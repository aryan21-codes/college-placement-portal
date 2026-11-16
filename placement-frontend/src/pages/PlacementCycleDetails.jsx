
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Building2,
  BriefcaseBusiness,
  Search,
  MapPin,
} from 'lucide-react';

import { getCompanies } from '../services/api';
import './PlacementCycleDetails.css';

function PlacementCycleDetails() {
  const navigate = useNavigate();  
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [companyFilter, setCompanyFilter] = useState('All');

  useEffect(() => {
    getCompanies()
      .then(setCompanies)
      .catch(() => setError('Unable to load placement drives. Please check the backend.'))
      .finally(() => setLoading(false));
  }, []);

  const jobProfiles = useMemo(
    () =>
      companies.flatMap((company) =>
        (company.drives || []).map((drive) => ({
          ...drive,
          companyName: company.name,
          companyLocation: company.location,
        }))
      ),
    [companies]
  );

  const filteredProfiles = jobProfiles.filter((drive) => {
    const matchesSearch =
      drive.companyName.toLowerCase().includes(search.toLowerCase()) ||
      drive.title.toLowerCase().includes(search.toLowerCase());

    const matchesCompany =
      companyFilter === 'All' || drive.companyName === companyFilter;

    return matchesSearch && matchesCompany;
  });

  function formatDate(date) {
    if (!date) return 'Not specified';

    return new Date(date).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  return (
    <div className="cycle-details-page">
      <Link to="/placement-statistics" className="back-link">
        <ArrowLeft size={16} />
        Back to Placement Cycles
      </Link>

      <div className="cycle-details-heading">
        <div>
          <span className="details-eyebrow">PLACEMENT CYCLE</span>
          <h2>CMRIT campus Internship Placement Cycle 2026-27</h2>
          <p>View companies and job profiles in this placement cycle.</p>
        </div>
      </div>

      <div className="cycle-details-grid">
        <aside className="cycle-info-card">
          <div className="info-calendar-icon">
            <CalendarDays size={22} />
          </div>

          <h3>Placement Cycle</h3>
          <p className="info-date">Mar 2026 – Jun 2027</p>

          <div className="info-divider" />

          <div className="info-stat">
            <Building2 size={17} />
            <span>Companies</span>
            <strong>{loading ? '—' : companies.length}</strong>
          </div>

          <div className="info-stat">
            <BriefcaseBusiness size={17} />
            <span>Job Profiles</span>
            <strong>{loading ? '—' : jobProfiles.length}</strong>
          </div>

          <div className="info-divider" />

          <h4>Important Links</h4>
          <p className="coming-soon">
            Student placement reports will be added next.
          </p>
        </aside>

        <section className="drive-section">
          <div className="drive-section-heading">
            <div>
              <h3>Companies & Job Profiles</h3>
              <p>
                {loading
                  ? 'Loading placement drives...'
                  : `${filteredProfiles.length} job profiles found`}
              </p>
            </div>
          </div>

          <div className="drive-filters">
            <div className="drive-search">
              <Search size={17} />
              <input
                type="text"
                placeholder="Search company or job title..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <select
              value={companyFilter}
              onChange={(event) => setCompanyFilter(event.target.value)}
              aria-label="Filter by company"
            >
              <option value="All">All Companies</option>
              {companies.map((company) => (
                <option key={company.id} value={company.name}>
                  {company.name}
                </option>
              ))}
            </select>
          </div>

          {error && <div className="api-error">{error}</div>}

          {loading ? (
            <div className="drive-empty">Loading job profiles...</div>
          ) : filteredProfiles.length === 0 ? (
            <div className="drive-empty">
              No matching job profiles found.
            </div>
          ) : (
            <div className="drive-table-wrapper">
              <table className="drive-table">
                <thead>
                  <tr>
                    <th>Company / Job Profile</th>
                    <th>Location</th>
                    <th>Package</th>
                    <th>Min. CGPA</th>
                    <th>Deadline</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredProfiles.map((drive) => (
                    <tr
  key={drive.id}
  onClick={() => navigate(`/job-profile/${drive.id}`)}
  style={{ cursor: 'pointer' }}
>
                      <td>
                        <div className="drive-company">
                          <strong>{drive.companyName}</strong>
                          <span>{drive.title}</span>
                        </div>
                      </td>

                      <td>
                        <span className="drive-location">
                          <MapPin size={14} />
                          {drive.companyLocation || 'Not specified'}
                        </span>
                      </td>

                      <td className="package-value">
                        ₹{drive.packageLPA} LPA
                      </td>

                      <td>{drive.minCGPA}</td>

                      <td>{formatDate(drive.deadline)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <p className="cycle-data-note">
        Company and job details are fetched from the backend. Application
        statuses are not currently available in its API.
      </p>
    </div>
  );
}

export default PlacementCycleDetails;
