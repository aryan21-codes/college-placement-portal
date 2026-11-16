
const API_BASE_URL = 'http://localhost:5001/api';

async function apiRequest(endpoint) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`);

  if (!response.ok) {
    throw new Error(`API request failed: ${response.status}`);
  }

  return response.json();
}

export const getCompanies = () => apiRequest('/companies');

export const getStudents = () => apiRequest('/students');

export const getPlacementStats = () =>
  apiRequest('/placements/stats');
