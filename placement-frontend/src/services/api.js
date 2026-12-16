export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:5001/api' : '/api')
).replace(/\/+$/, '');

export const BACKEND_ORIGIN = API_BASE_URL.replace(/\/api$/, '');

async function apiRequest(endpoint, options = {}) {
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;
  const token = localStorage.getItem('accessToken');

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : null;

  if (!response.ok) {
    const error = new Error(
      data?.message || `API request failed (${response.status})`
    );
    error.status = response.status;
    error.fieldErrors = data?.fieldErrors || null;
    throw error;
  }

  return data;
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

export const extractJobFromPdf = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest('/jobs/extract-pdf', {
    method: 'POST',
    body: formData,
  });
};

export const createJobPost = (payload, file = null) => {
  const formData = new FormData();
  formData.append('payload', JSON.stringify(payload));
  if (file) {
    formData.append('file', file);
  }
  return apiRequest('/jobs', {
    method: 'POST',
    body: formData,
  });
};

export const updateDriveStatus = (driveId, payload) =>
  apiRequest(`/placements/drives/${driveId}/status`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const updateDriveSettings = (driveId, payload) =>
  apiRequest(`/placements/drives/${driveId}/settings`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const bulkUpdateDriveApplications = (driveId, payload) =>
  apiRequest(`/placements/drives/${driveId}/applications/bulk`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const sendDriveReminder = (driveId, payload = {}) =>
  apiRequest(`/placements/drives/${driveId}/reminders`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export const getCycleAbsences = (identifier) =>
  apiRequest(`/placements/cycles/${identifier}/absences`);

export const recordDriveAbsence = (driveId, payload) =>
  apiRequest(`/placements/drives/${driveId}/absences`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });

export async function downloadCycleAbsencesCsv(identifier) {
  const token = localStorage.getItem('accessToken');
  const response = await fetch(
    `${API_BASE_URL}/placements/cycles/${encodeURIComponent(identifier)}/absences/export`,
    {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }
  );
  if (!response.ok) {
    throw new Error(`Failed to export absence report (${response.status})`);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `Absence_Report_${identifier}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const getStudentPlacementDetail = (studentId) =>
  apiRequest(`/placements/students/${studentId}`);

export const getCoordinatorStudentProfile = (studentId) =>
  apiRequest(`/students/${studentId}`);

export const updateDriveProfile = (driveId, payload) =>
  apiRequest(`/placements/drives/${driveId}/profile`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });

export const updateDriveQuestions = (driveId, screeningQuestions) =>
  apiRequest(`/placements/drives/${driveId}/questions`, {
    method: 'PATCH',
    body: JSON.stringify({ screeningQuestions }),
  });

export const updateDriveStages = (driveId, stages) =>
  apiRequest(`/placements/drives/${driveId}/stages`, {
    method: 'PATCH',
    body: JSON.stringify({ stages }),
  });

export const updateDriveTalentLens = (driveId, config) =>
  apiRequest(`/placements/drives/${driveId}/talentlens`, {
    method: 'PATCH',
    body: JSON.stringify(config),
  });
