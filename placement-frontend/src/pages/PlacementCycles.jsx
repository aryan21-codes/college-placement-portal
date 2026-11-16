
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  Building2,
  BriefcaseBusiness,
  ArrowRight,
} from 'lucide-react';

import { getCompanies } from '../services/api';
import './PlacementCycles.css';

function PlacementCycles() {
  const [companies, setCompanies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getCompanies()
      .then((data) => setCompanies(data))
      .catch(() => setError('Unable to load company data. Check the backend server.'))
      .finally(() => setLoading(false));
  }, []);

  const totalDrives = companies.reduce(
    (total, company) => total + (company.drives?.length || 0),
    0
  );

  return (
    <div className="cycles-page">
      <div className="cycles-heading">
        <div>
          <h2>Placement Cycle</h2>
          <p>View and manage placement cycles for your institution.</p>
        </div>
      </div>

      {error && <div className="api-error">{error}</div>}

      <div className="cycle-list">
        <Link
          to="/placement-cycle/2026-27"
          className="cycle-card"
        >
          <div className="cycle-icon">
            <CalendarDays size={25} />
          </div>

          <div className="cycle-information">
            <span className="cycle-label">PLACEMENT CYCLE</span>

            <h3>
              CMRIT campus Internship Placement Cycle 2026-27
            </h3>

            <div className="cycle-meta">
              <span>
                <CalendarDays size={15} />
                Mar 2026 – Jun 2027
              </span>

              <span>
                <Building2 size={15} />
                {loading ? 'Loading...' : `${companies.length} Companies`}
              </span>

              <span>
                <BriefcaseBusiness size={15} />
                {loading ? 'Loading...' : `${totalDrives} Job Profiles`}
              </span>
            </div>
          </div>

          <div className="cycle-arrow">
            <ArrowRight size={20} />
          </div>
        </Link>
      </div>

      {!loading && companies.length > 0 && (
        <div className="connected-companies">
          <h3>Companies connected to the backend</h3>

          <div className="company-chips">
            {companies.map((company) => (
              <span className="company-chip" key={company.id}>
                {company.name}
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="cycle-note">
        Cycle name and dates are demo information. Company and job
        profile counts are fetched from the backend.
      </p>
    </div>
  );
}

export default PlacementCycles;
