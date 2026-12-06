
const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:5001/api' : '/api')
).replace(/\/+$/, '')
const TOKEN_KEY = 'accessToken'

export const auth = {
  setToken: (token) => localStorage.setItem(TOKEN_KEY, token),
  getToken: () => localStorage.getItem(TOKEN_KEY),
  clearToken: () => localStorage.removeItem(TOKEN_KEY),
}

function queryString(params = {}) {
  const query = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      query.set(key, value)
    }
  })

  const value = query.toString()
  return value ? `?${value}` : ''
}

async function request(endpoint, options = {}) {
  const token = auth.getToken()
  const isFormData = options.body instanceof FormData

  const headers = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': 'true',
    ...(options.body && !isFormData
      ? { 'Content-Type': 'application/json' }
      : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  }

  let response

  try {
    response = await fetch(
      `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`,
      {
        ...options,
        headers,
      }
    )
  } catch (error) {
    throw new Error(
      `Unable to connect to backend. Check ngrok, backend status and CORS. ${error.message}`,
      { cause: error }
    )
  }

  const contentType = response.headers.get('content-type') || ''

  const payload = contentType.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    const error = new Error(
      payload?.error?.message ||
      payload?.message ||
      `API request failed (${response.status})`
    )

    error.status = response.status
    error.code = payload?.error?.code
    error.details = payload?.error?.details
    error.retryAfter = response.headers.get('Retry-After')

    if (
      response.status === 401 &&
      ['TOKEN_EXPIRED', 'INVALID_TOKEN', 'MISSING_TOKEN'].includes(error.code)
    ) {
      auth.clearToken()
    }

    throw error
  }

  return payload
}

const get = (path, params) =>
  request(`${path}${queryString(params)}`)

const post = (path, body) =>
  request(path, {
    method: 'POST',
    body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
  })

const patch = (path, body) =>
  request(path, {
    method: 'PATCH',
    body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
  })

const put = (path, body) =>
  request(path, {
    method: 'PUT',
    body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
  })

const del = (path) =>
  request(path, { method: 'DELETE' })

const api = {
  request,
  get,
  post,
  patch,
  put,
  delete: del,

  auth: {
    login: (credentials) => post('/auth/login', credentials),
    me: () => get('/auth/me'),
    changePassword: (body) => post('/auth/change-password', body),
    logout: () => auth.clearToken(),
  },

  health: {
    check: () => get('/health'),
    database: () => get('/db-test'),
  },

  students: {
    me: () => get('/students/me'),

    updateMe: (body) =>
      patch('/students/me/profile', body),

    uploadPhoto: (file) => {
      const formData = new FormData()
      formData.append('photo', file)
      return post('/students/me/photo', formData)
    },

    contactStatus: (fieldName) =>
      get('/students/me/verification/status', { fieldName }),

    requestOtp: (fieldName) =>
      post('/students/me/verification/request', { fieldName }),

    resendOtp: (fieldName) =>
      post('/students/me/verification/resend', { fieldName }),

    confirmOtp: (fieldName, otp) =>
      post('/students/me/verification/confirm', { fieldName, otp }),

    myEducation: () =>
      get('/students/me/education'),

    uploadEducationDocument: (
      educationId,
      file,
      type,
      semesterResultId
    ) => {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('type', type)

      if (semesterResultId) {
        formData.append('semesterResultId', semesterResultId)
      }

      return post(
        `/students/me/education/${encodeURIComponent(educationId)}/documents`,
        formData
      )
    },

    list: (params) =>
      get('/students', params),

    create: (body) =>
      post('/students', body),

    byId: (id) =>
      get(`/students/${encodeURIComponent(id)}`),

    updateRestricted: (id, body) =>
      patch(`/students/${encodeURIComponent(id)}/restricted`, body),

    updateFieldPolicy: (id, body) =>
      patch(`/students/${encodeURIComponent(id)}/field-policy`, body),

    verifyEducation: (studentId, educationId, body) =>
      patch(`/students/${studentId}/education/${educationId}/verify`, body),

    verifyDocument: (studentId, documentId, body) =>
      patch(`/students/${studentId}/documents/${documentId}/verify`, body),

    auditLogs: (id) =>
      get(`/students/${encodeURIComponent(id)}/audit-logs`),
  },

  profileRequests: {
    create: (body) =>
      post('/profile-requests', body),

    createWithDocument: (fields, file) => {
      const formData = new FormData()

      Object.entries(fields).forEach(([key, value]) => {
        formData.append(key, value)
      })

      if (file) {
        formData.append('supportingDocument', file)
      }

      return post('/profile-requests', formData)
    },

    mine: (params) =>
      get('/profile-requests/me', params),

    list: (params) =>
      get('/profile-requests', params),

    byId: (id) =>
      get(`/profile-requests/${encodeURIComponent(id)}`),

    review: (id, body) =>
      patch(`/profile-requests/${encodeURIComponent(id)}/review`, body),
  },

  identityVerification: {
    status: () =>
      get('/identity-verification/status'),

    start: () =>
      post('/identity-verification/start', {}),

    complete: (id) =>
      post(`/identity-verification/${encodeURIComponent(id)}/complete`, {}),

    cancel: (id, reason) =>
      post(
        `/identity-verification/${encodeURIComponent(id)}/cancel`,
        reason ? { reason } : {}
      ),
  },

  education: {
    create: (body) =>
      post('/education', body),

    list: (params) =>
      get('/education', params),

    byId: (id) =>
      get(`/education/${encodeURIComponent(id)}`),

    byStudent: (id) =>
      get(`/education/student/${encodeURIComponent(id)}`),

    gaps: (id) =>
      get(`/education/student/${encodeURIComponent(id)}/gaps`),

    update: (id, body) =>
      put(`/education/${encodeURIComponent(id)}`, body),

    remove: (id) =>
      del(`/education/${encodeURIComponent(id)}`),

    verify: (id, body) =>
      patch(`/education/${encodeURIComponent(id)}/verify`, body),

    lock: (id, body) =>
      patch(`/education/${encodeURIComponent(id)}/lock`, body),
  },

  semesterResults: {
    create: (body) =>
      post('/semester-results', body),

    bulk: (body) =>
      post('/semester-results/bulk', body),

    byEducation: (id) =>
      get(`/semester-results/education/${encodeURIComponent(id)}`),

    byId: (id) =>
      get(`/semester-results/${encodeURIComponent(id)}`),

    update: (id, body) =>
      put(`/semester-results/${encodeURIComponent(id)}`, body),

    remove: (id) =>
      del(`/semester-results/${encodeURIComponent(id)}`),
  },

  documents: {
    create: (body) =>
      post('/documents', body),

    list: (params) =>
      get('/documents', params),

    byId: (id) =>
      get(`/documents/${encodeURIComponent(id)}`),

    byEducation: (id) =>
      get(`/documents/education/${encodeURIComponent(id)}`),

    bySemester: (id) =>
      get(`/documents/semester/${encodeURIComponent(id)}`),

    byStudent: (id) =>
      get(`/documents/student/${encodeURIComponent(id)}`),

    update: (id, body) =>
      put(`/documents/${encodeURIComponent(id)}`, body),

    remove: (id) =>
      del(`/documents/${encodeURIComponent(id)}`),
  },

  companies: {
    list: () =>
      get('/companies'),

    byId: (id) =>
      get(`/companies/${encodeURIComponent(id)}`),
  },

  placements: {
    stats: () =>
      get('/placements/stats'),
  },

  applications: {
    listDrives: () =>
      get('/applications/drives'),

    apply: (driveId) =>
      post('/applications', { driveId }),

    listMine: () =>
      get('/applications/me'),
  },

  workExperience: {
    list: () =>
      get('/work-experience'),

    byId: (id) =>
      get(`/work-experience/${encodeURIComponent(id)}`),

    create: (body) =>
      post('/work-experience', body),

    update: (id, body) =>
      put(`/work-experience/${encodeURIComponent(id)}`, body),

    remove: (id) =>
      del(`/work-experience/${encodeURIComponent(id)}`),
  },

  files: {
    url: (path) =>
      `${API_BASE_URL.replace(/\/api$/, '')}${path.startsWith('/') ? path : `/${path}`}`,

    authenticatedFetch: async (path) => {
      const base = API_BASE_URL.replace(/\/api$/, '')
      const token = auth.getToken()

      const response = await fetch(`${base}${path}`, {
        headers: token
          ? { Authorization: `Bearer ${token}` }
          : {},
      })

      if (!response.ok) {
        throw new Error(`File request failed (${response.status})`)
      }

      return response.blob()
    },
  },
}

export default api
