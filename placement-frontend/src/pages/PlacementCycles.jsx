import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import { getPlacementCycles } from '../services/api';
import HelpWidget from '../components/common/HelpWidget';
import './PlacementCycles.css';

function PlacementCycles() {
  const [cycles, setCycles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getPlacementCycles()
      .then((data) => setCycles(data))
      .catch(() => setError('Unable to load placement cycles. Please check backend server.'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="cycles-page-container">
      <div className="cycles-page-inner">
        <div className="cycles-card-container">
          <h2 className="cycles-page-title">Placement Cycle</h2>

          {error && <div className="api-error-banner">{error}</div>}

          {loading ? (
            <div className="cycles-loading">Loading placement cycles...</div>
          ) : (
            <div className="cycles-list">
              {cycles.map((cycle) => (
                <Link
                  key={cycle.id || cycle.slug}
                  to={`/placement-cycle/${cycle.slug || cycle.id}`}
                  className="cycle-card-item"
                >
                  <div className="cycle-calendar-box">
                    <CalendarDays size={26} strokeWidth={1.75} />
                  </div>

                  <div className="cycle-text-block">
                    <h3 className="cycle-title">{cycle.title}</h3>
                    <p className="cycle-date-range">{cycle.dateRange || cycle.shortDateRange}</p>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      <HelpWidget />
    </div>
  );
}

export default PlacementCycles;
