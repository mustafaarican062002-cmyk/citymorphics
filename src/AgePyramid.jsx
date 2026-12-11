import React from 'react';

const format = (value) => Math.round(value).toLocaleString('en-US');

export default function AgePyramid({ profile }) {
  const rows = profile?.agePyramid || [];
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.flatMap((row) => [row.female, row.male]));

  return (
    <section className="age-pyramid" aria-label="Estimated population by age and sex">
      <div className="age-pyramid-head">
        <div>
          <small>POPULATION PROFILE</small>
          <h3>Age & sex structure</h3>
        </div>
        <span>WorldPop model · {profile.year}</span>
      </div>
      <div className="age-pyramid-legend">
        <span>
          <i className="female" />
          Female
        </span>
        <span>
          <i className="male" />
          Male
        </span>
      </div>
      <div className="age-pyramid-rows">
        {rows.map((row, index) => (
          <div className="age-pyramid-row" key={`${row.age}-${index}`}>
            <div className="age-pyramid-bar female">
              <span style={{ width: `${Math.max(1, (row.female / max) * 100)}%` }} />
            </div>
            <small>{row.age}</small>
            <div className="age-pyramid-bar male">
              <span style={{ width: `${Math.max(1, (row.male / max) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>
      <p>
        Estimated residents by age band. This is a modeled population estimate, not individual-level or census-record
        data.
      </p>
    </section>
  );
}
