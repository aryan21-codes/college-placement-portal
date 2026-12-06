import { NavLink } from 'react-router-dom';
import {
  BriefcaseBusiness,
  Users,
  Bell,
  BarChart3,
  ChevronDown,
  CircleHelp,
  GraduationCap,
  Sparkles,
} from 'lucide-react';
import './Sidebar.css';

const STUDENT_PORTAL_URL = import.meta.env.VITE_STUDENT_URL || '/';

function Sidebar() {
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

        <a
          href={STUDENT_PORTAL_URL}
          className="rail-icon"
          title="Student Portal"
        >
          <GraduationCap size={19} />
        </a>

        <div className="rail-icon" title="Notices">
          <Bell size={19} />
        </div>

        <div className="rail-spacer" />

        <div className="rail-icon" title="Help">
          <CircleHelp size={19} />
        </div>

        {/* Teal avatar with VM as in Image 6 */}
        <div className="rail-avatar">VM</div>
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
          <NavLink to="/placement-statistics" className="classic-app-link">
            <span>‹</span>
            Back to the classic app
          </NavLink>
        </div>
      </aside>
    </div>
  );
}

export default Sidebar;
