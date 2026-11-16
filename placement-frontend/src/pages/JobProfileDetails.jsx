
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  MapPin,
  BriefcaseBusiness,
  CalendarDays,
} from 'lucide-react';

import { getCompanies } from '../services/api';
import './JobProfileDetails.css';

const sections = [
  'Collaborators',
  'Summary',
  'Details',
  'Additional Info',
  'TalentLens',
  'Additional Questions',
  'Applicable Courses',
  'Eligibility',
  'Stages',
  'Attached Documents',
  'Category',
  'Withdrawal Options',
  'Advanced Options',
  'Communication Log',
];

function JobProfileDetails() {
  const { driveId } = useParams();

  const [profile, setProfile] = useState(null);
  const [company, setCompany] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState('Summary');

  useEffect(() => {
    getCompanies()
      .then((companies) => {
        for (const item of companies) {
          const drive = (item.drives || []).find(
            (drive) => drive.id === driveId
          );

          if (drive) {
            setProfile(drive);
            setCompany(item);
            return;
          }
        }

        setError('Job profile not found.');
      })
      .catch(() => {
        setError('Unable to load job profile. Please check the backend.');
      })
      .finally(() => setLoading(false));
  }, [driveId]);

  function formatDate(date) {
    if (!date) return 'Not specified';

    return new Date(date).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  if (loading) {
    return <div className="drive-empty">Loading job profile...</div>;
  }

  if (error || !profile || !company) {
    return (
      <div className="api-error">
        {error || 'Job profile not found.'}
      </div>
    );
  }

  const summaryDetails = [
    { label: 'Company', value: company.name },
    { label: 'Job Title', value: profile.title },
    { label: 'Location', value: company.location || 'Not specified' },
    { label: 'Package', value: `₹${profile.packageLPA} LPA` },
    { label: 'Minimum CGPA', value: profile.minCGPA },
    { label: 'Application Deadline', value: formatDate(profile.deadline) },
  ];

  return (
    <div className="job-profile-page">

      <Link to="/placement-cycle/2026-27" className="back-link">
        <ArrowLeft size={16} />
        Back to Placement Cycle
      </Link>

      <section className="job-profile-header">
        <div>
          <span className="details-eyebrow">JOB PROFILE</span>
          <h2>{profile.title}</h2>
          <h3>{company.name}</h3>
        </div>

        <div className="job-profile-meta">
          <span>
            <MapPin size={16} />
            {company.location || 'Not specified'}
          </span>

          <span>
            <BriefcaseBusiness size={16} />
            Campus Placement
          </span>

          <span>
            <CalendarDays size={16} />
            {formatDate(profile.deadline)}
          </span>
        </div>
      </section>

      <div className="job-profile-layout">

        <aside className="job-profile-menu">
          <h3>Job Profile Sections</h3>

          <nav>
            {sections.map((section) => (
              <button
                key={section}
                type="button"
                className={
                  activeSection === section ? 'active' : ''
                }
                onClick={() => setActiveSection(section)}
              >
                {section}
              </button>
            ))}
          </nav>
        </aside>

        <section className="job-profile-content">
          <div className="job-profile-content-heading">
            <h3>{activeSection}</h3>
          </div>

          {activeSection === 'Summary' ? (
            <div className="job-summary-grid">
              {summaryDetails.map((item) => (
                <div className="job-summary-item" key={item.label}>
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                </div>
              ))}
            </div>
          ) : (
            <div className="section-placeholder">
              <h4>{activeSection}</h4>
              <p>
                This section is not connected to the backend yet.
                We can implement it using the available data and
                requirements.
              </p>
            </div>
          )}
        </section>

      </div>
    </div>
  );
}

export default JobProfileDetails;
