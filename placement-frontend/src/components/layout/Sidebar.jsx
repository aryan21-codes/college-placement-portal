
import { NavLink } from 'react-router-dom';
import {
  GraduationCap,
  BriefcaseBusiness,
  Users,
  Bell,
  BarChart3,
  ChevronDown,
  CircleHelp,
} from 'lucide-react';

import './Sidebar.css';

function Sidebar() {
  return (
    <div className="sidebar-shell">
      {/* Narrow icon rail */}
      <div className="sidebar-icon-rail">
        <div className="rail-logo">
          <GraduationCap size={23} />
        </div>

        <div className="rail-icon active">
          <BriefcaseBusiness size={19} />
        </div>

        <div className="rail-icon">
          <Users size={19} />
        </div>

        <div className="rail-icon">
          <Bell size={19} />
        </div>

        <div className="rail-spacer" />

        <div className="rail-icon">
          <CircleHelp size={19} />
        </div>

        <div className="rail-avatar">PA</div>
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

          <div className="nav-link nav-link-muted">
            <Users size={18} />
            <span>Students</span>
          </div>

          <p className="nav-heading group-heading">ENGAGEMENT</p>

          <div className="nav-link nav-link-muted">
            <Bell size={18} />
            <span>Notices</span>
          </div>
        </div>

        <div className="sidebar-bottom">
          <div className="classic-app-link">
            <span>‹</span>
            Back to the classic app
          </div>
        </div>
      </aside>
    </div>
  );
}

export default Sidebar;
