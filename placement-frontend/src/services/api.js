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

export const getPlacementStats = () => apiRequest('/placements/stats');

export const getPlacementCycles = () => apiRequest('/placements/cycles');

export const getPlacementCycleById = (identifier) =>
  apiRequest(`/placements/cycles/${identifier}`);

export const getCycleDrives = (identifier, params = {}) => {
  const query = new URLSearchParams();
  if (params.status && params.status !== 'All') query.append('status', params.status);
  if (params.search) query.append('search', params.search);
  const qStr = query.toString();
  return apiRequest(`/placements/cycles/${identifier}/drives${qStr ? `?${qStr}` : ''}`);
};

export const getCycleStudents = (identifier, params = {}) => {
  const query = new URLSearchParams();
  if (params.filter) query.append('filter', params.filter);
  if (params.search) query.append('search', params.search);
  const qStr = query.toString();
  return apiRequest(`/placements/cycles/${identifier}/students${qStr ? `?${qStr}` : ''}`);
};

export const getPlacementDriveById = (id) =>
  apiRequest(`/placements/drives/${id}`);
