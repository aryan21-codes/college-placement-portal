
import { Outlet, useLocation } from 'react-router-dom';

import Sidebar from './Sidebar';
import Topbar from './Topbar';

import './DashboardLayout.css';

const pageDetails = {
  '/': {
    title: 'Dashboard',
    subtitle: 'Welcome to your placement management workspace.',
  },
  '/placement-statistics': {
    title: 'Placement Statistics',
    subtitle: 'Explore placement cycles and placement records.',
  },
  '/placement-cycle/2026-27': {
  title: 'Placement Cycle',
  subtitle: 'CMRIT campus Internship Placement Cycle 2026-27',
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

function DashboardLayout() {
  const location = useLocation();

  const currentPage = location.pathname.startsWith('/job-profile/')
  ? {
      title: 'Job Profile',
      subtitle: 'View company and job profile details.',
    }
  : pageDetails[location.pathname] || pageDetails['/'];

  return (
    <div className="app-layout">
      <Sidebar />

      <div className="main-area">
        <Topbar
          title={currentPage.title}
          subtitle={currentPage.subtitle}
        />

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default DashboardLayout;
