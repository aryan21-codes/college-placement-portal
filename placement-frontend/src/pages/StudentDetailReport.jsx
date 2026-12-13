import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Mail, Phone, GraduationCap, Briefcase, Award, AlertTriangle } from 'lucide-react';
import { getCoordinatorStudentProfile, getStudentPlacementDetail } from '../services/api';
import './StudentDetailReport.css';

function StudentDetailReport() {
  const { studentId } = useParams();
  const navigate = useNavigate();

  const [profileRes, setProfileRes] = useState(null);
  const [placementRes, setPlacementRes] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([
      getStudentPlacementDetail(studentId),
      getCoordinatorStudentProfile(studentId).catch(() => null),
    ])
      .then(([placementData, studentProfile]) => {
        if (!active) return;
        setPlacementRes(placementData?.data || placementData);
        setProfileRes(studentProfile?.data || studentProfile);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Failed to load student report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [studentId]);

  if (loading) {
    return <div className="student-detail-loading">Loading student report...</div>;
  }

  if (error || !placementRes) {
    return (
      <div className="student-detail-error">
        <div className="api-error-banner">{error || 'Student not found.'}</div>
        <button type="button" className="student-back-btn" onClick={() => navigate(-1)}>
          ← Go Back
        </button>
      </div>
    );
  }

  const student = placementRes;
  const extended = profileRes || {};
  const applications = student.applications || [];
  const offers = student.offers || [];
  const absences = student.absences || [];
  const educations = extended.educations || [];
  const skills = extended.skills || [];
  const workExperiences = extended.workExperiences || [];

  return (
    <div className="student-detail-page">
      <div className="student-detail-header">
        <button type="button" className="student-back-btn" onClick={() => navigate(-1)}>
          <ChevronLeft size={16} />
          <span>Back</span>
        </button>

        <div className="student-hero-row">
          <div className="student-avatar-badge">
            {String(student.name || 'ST')
              .split(' ')
              .slice(0, 2)
              .map((p) => p[0])
              .join('')
              .toUpperCase()}
          </div>
          <div className="student-hero-meta">
            <h1>{student.name}</h1>
            <p className="student-subline">
              <strong>{student.usn}</strong> &bull; {student.branch || student.department || '-'} &bull;
              Batch {student.batch ?? '-'} &bull; CGPA {student.cgpa ?? '-'}
            </p>
            <div className="student-contact-pills">
              <span>
                <Mail size={13} /> {student.personalEmail || student.user?.email || '-'}
              </span>
              <span>
                <Phone size={13} /> {student.phoneNumber || '-'}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="student-detail-grid">
        <section className="student-card">
          <h2>
            <GraduationCap size={16} /> Academic Summary
          </h2>
          <div className="student-kv-grid">
            <div>
              <span>Department</span>
              <strong>{student.department || '-'}</strong>
            </div>
            <div>
              <span>Course / Program</span>
              <strong>{[student.course, student.program].filter(Boolean).join(' • ') || '-'}</strong>
            </div>
            <div>
              <span>Class X %</span>
              <strong>{student.tenthPercentage ?? '-'}</strong>
            </div>
            <div>
              <span>Class XII %</span>
              <strong>{student.twelfthPercentage ?? '-'}</strong>
            </div>
            <div>
              <span>Backlogs</span>
              <strong>{student.hasBacklogs ? 'Yes' : 'No'}</strong>
            </div>
            <div>
              <span>Category / Gender</span>
              <strong>{[student.category, student.gender].filter(Boolean).join(' • ') || '-'}</strong>
            </div>
          </div>

          {educations.length > 0 && (
            <div className="student-sublist">
              <h3>Education Records</h3>
              {educations.map((ed) => (
                <div key={ed.id} className="sublist-item">
                  <strong>{ed.type}</strong> — {ed.institutionName || ed.boardOrUniversity || '-'} (
                  {ed.percentage ? `${ed.percentage}%` : ed.cgpa ? `${ed.cgpa} CGPA` : '-'})
                </div>
              ))}
            </div>
          )}

          {skills.length > 0 && (
            <div className="student-sublist">
              <h3>Skills</h3>
              <div className="skills-pill-row">
                {skills.map((sk) => (
                  <span key={sk.id} className="skill-pill">
                    {sk.skillName} ({sk.proficiency})
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="student-card">
          <h2>
            <Award size={16} /> Offers ({offers.length})
          </h2>
          {offers.length === 0 ? (
            <p className="empty-muted">No offers recorded yet.</p>
          ) : (
            <table className="detail-mini-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Role</th>
                  <th>Offered CTC</th>
                  <th>Location</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((o) => (
                  <tr key={o.id}>
                    <td>{o.drive?.company?.name || '-'}</td>
                    <td>
                      <Link to={`/job-profile/${o.driveId}`} className="detail-link">
                        {o.drive?.title || '-'}
                      </Link>
                    </td>
                    <td>{o.offeredCTC || (o.ctcValue ? `₹ ${o.ctcValue} LPA` : '-')}</td>
                    <td>{o.location || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <h2 className="section-spacer">
            <Briefcase size={16} /> Applications ({applications.length})
          </h2>
          {applications.length === 0 ? (
            <p className="empty-muted">No applications submitted yet.</p>
          ) : (
            <table className="detail-mini-table">
              <thead>
                <tr>
                  <th>Company</th>
                  <th>Job Profile</th>
                  <th>Stage</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {applications.map((a) => (
                  <tr key={a.id}>
                    <td>{a.drive?.company?.name || '-'}</td>
                    <td>
                      <Link to={`/job-profile/${a.driveId}`} className="detail-link">
                        {a.drive?.title || '-'}
                      </Link>
                    </td>
                    <td>Stage {a.currentStage ?? a.stage ?? 0}</td>
                    <td>{a.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {workExperiences.length > 0 && (
            <div className="student-sublist">
              <h3>Work Experience</h3>
              {workExperiences.map((w) => (
                <div key={w.id} className="sublist-item">
                  <strong>{w.jobTitle}</strong> at {w.companyName} ({w.positionType})
                </div>
              ))}
            </div>
          )}

          {absences.length > 0 && (
            <div className="student-sublist">
              <h3>
                <AlertTriangle size={14} /> Recorded Absences ({absences.length})
              </h3>
              {absences.map((ab) => (
                <div key={ab.id} className="sublist-item">
                  <strong>{ab.drive?.company?.name || '-'}</strong> ({ab.stage}) — {ab.reason || ab.status}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default StudentDetailReport;
