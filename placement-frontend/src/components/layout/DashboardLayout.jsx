import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Topbar from './Topbar';
import './DashboardLayout.css';

const pageDetails = {
  '/': {
    title: 'Dashboard',
    subtitle: 'Welcome to your placement management workspace.',
  },
  '/student-statistics': {
    title: 'Student Statistics',
    subtitle: 'View student placement information.',
  },
  '/companies': {
    title: 'Companies',
    subtitle: 'Explore companies participating in campus placements.',
  },
  '/settings': {
    title: 'Settings',
    subtitle: 'Manage portal preferences.',
  },
};

function DashboardLayout({ user, onLogout }) {
  const location = useLocation();

  // Placement portal screens have their own headers matching the screenshots
  const isPlacementFlow =
    location.pathname === '/' ||
    location.pathname === '/placement-statistics' ||
    location.pathname.startsWith('/placement-cycle') ||
    location.pathname.startsWith('/job-profile') ||
    location.pathname.startsWith('/placement-report');

  const currentPage = pageDetails[location.pathname] || pageDetails['/'];

  return (
    <div className="app-layout">
      <Sidebar user={user} onLogout={onLogout} />

      <div className="main-area">
        {!isPlacementFlow && (
          <Topbar
            title={currentPage.title}
            subtitle={currentPage.subtitle}
          />
        )}

        <main className={`page-content ${isPlacementFlow ? 'full-bleed' : ''}`}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;
