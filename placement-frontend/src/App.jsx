import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

import DashboardLayout from './components/layout/DashboardLayout';
import PlacementCycles from './pages/PlacementCycles';
import PlacementCycleDetails from './pages/PlacementCycleDetails';
import JobProfileDetails from './pages/JobProfileDetails';
import StudentPlacementReport from './pages/StudentPlacementReport';

function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route element={<DashboardLayout />}>
          <Route
            path="/"
            element={<Navigate to="/placement-statistics" replace />}
          />

          <Route
            path="/placement-statistics"
            element={<PlacementCycles />}
          />

          <Route
            path="/placement-cycle/:cycleId"
            element={<PlacementCycleDetails />}
          />

          <Route
            path="/placement-cycle/:cycleId/report"
            element={<StudentPlacementReport />}
          />

          <Route
            path="/placement-report"
            element={<StudentPlacementReport />}
          />

          <Route
            path="/job-profile/:driveId"
            element={<JobProfileDetails />}
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
