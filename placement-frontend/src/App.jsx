
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

import DashboardLayout from './components/layout/DashboardLayout';
import PlacementCycles from './pages/PlacementCycles';
import PlacementCycleDetails from './pages/PlacementCycleDetails';
import JobProfileDetails from './pages/JobProfileDetails';

function App() {
  return (
    <BrowserRouter>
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
            path="/placement-cycle/2026-27"
            element={<PlacementCycleDetails />}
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
