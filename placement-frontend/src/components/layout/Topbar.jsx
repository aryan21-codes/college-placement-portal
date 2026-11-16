
import { Bell, ChevronDown } from 'lucide-react';
import './Topbar.css';

function Topbar({ title = 'Dashboard', subtitle = 'Welcome to your placement management workspace.' }) {
  return (
    <header className="topbar">
      <div className="topbar-heading">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>

      <div className="topbar-actions">
        <span className="academic-year">Academic Year 2026–27</span>

        <button className="notification-button" aria-label="Notifications">
          <Bell size={19} />
          <span className="notification-dot"></span>
        </button>

        <div className="profile-section">
          <div className="profile-avatar">PA</div>

          <div className="profile-info">
            <span className="profile-name">Placement Admin</span>
            <span className="profile-role">Administrator</span>
          </div>

          <ChevronDown size={16} className="profile-chevron" />
        </div>
      </div>
    </header>
  );
}

export default Topbar;
