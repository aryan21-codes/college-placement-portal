import { NavLink } from 'react-router-dom';
import {
  BriefcaseBusiness,
  Users,
  Bell,
  BarChart3,
  ChevronDown,
  CircleHelp,
  LogOut,
  Sparkles,
} from 'lucide-react';
import './Sidebar.css';

function getInitials(user) {
  const name = user?.name || user?.email || 'VM';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return String(name).slice(0, 2).toUpperCase();
}

function Sidebar({ user, onLogout }) {
  const avatarInitials = getInitials(user);
  return (
    <div className="sidebar-shell">
      {/* Narrow icon rail matching Image 6 */}
      <div className="sidebar-icon-rail">
        <div className="rail-logo">
          <Sparkles size={20} className="rail-logo-icon" />
        </div>

        <NavLink
          to="/placement-statistics"
          className={({ isActive }) => `rail-icon ${isActive ? 'active' : ''}`}
          title="Placements"
        >
          <BriefcaseBusiness size={19} />
        </NavLink>

        <NavLink
          to="/placement-report"
          className={({ isActive }) => `rail-icon ${isActive ? 'active' : ''}`}
          title="Students"
        >
          <Users size={19} />
        </NavLink>

        <div className="rail-icon" title="Notices">
          <Bell size={19} />
        </div>

        <div className="rail-spacer" />

        <div className="rail-icon" title="Help">
          <CircleHelp size={19} />
        </div>

        {/* User avatar */}
        <div className="rail-avatar" title={user?.email || 'Placement Portal'}>
          {avatarInitials}
        </div>
      </div>

      {/* Main navigation sidebar */}
      <aside className="sidebar">
        <div className="sidebar-heading">
          <span>Placements</span>
          <ChevronDown size={15} />
        </div>

        <div className="sidebar-navigation">
          <p className="nav-heading">JOBS</p>

          <nav>
            <NavLink
              to="/placement-statistics"
              className={({ isActive }) =>
                `nav-link ${isActive ? 'active' : ''}`
              }
            >
              <BarChart3 size={18} />
              <span>Placement Stats</span>
            </NavLink>
          </nav>

          <p className="nav-heading group-heading">RELATIONSHIPS</p>

          <NavLink
            to="/placement-report"
            className={({ isActive }) =>
              `nav-link ${isActive ? 'active' : ''}`
            }
          >
            <Users size={18} />
            <span>Students</span>
          </NavLink>

          <p className="nav-heading group-heading">ENGAGEMENT</p>

          <div className="nav-link nav-link-muted">
            <Bell size={18} />
            <span>Notices</span>
          </div>
        </div>

        <div className="sidebar-bottom">
          {onLogout ? (
            <button
              type="button"
              onClick={onLogout}
              className="classic-app-link"
              style={{ background: 'none', border: 'none', width: '100%', textAlign: 'left' }}
            >
              <LogOut size={15} />
              <span>Sign Out</span>
            </button>
          ) : (
            <NavLink to="/placement-statistics" className="classic-app-link">
              <span>‹</span>
              Back to the classic app
            </NavLink>
          )}
        </div>
      </aside>
    </div>
  );
}

export default Sidebar;
