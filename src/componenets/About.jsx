import HeaderNav from "./HeaderNav.jsx";
import TransitionLink from "./TransitionLink.jsx";
import { caseStudies } from "../data/projects.js";
import { getSiteProfile } from "../data/siteProfile.js";
import "./About.css";

export default function About() {
  const profile = getSiteProfile();
  const contacts = [["Contra", profile.contraUrl], ["LinkedIn", profile.linkedinUrl], ["Instagram", profile.instagramUrl], ["Spline Community", profile.splineUrl]].filter(([, url]) => url);
  return (
    <>
      <HeaderNav />
      <main className="ab">
        <section className="ab-intro">
          <img src={profile.avatarUrl || "/avatar.webp"} alt={profile.name} width="240" height="240" />
          <div>
            <h1>{profile.name}</h1>
            <p className="ab-bio">{profile.aboutBio}</p>
            <p className="ab-facts">{[profile.aboutTitle, profile.rating && `rated ${profile.rating}`, profile.location && `based in ${profile.location}, works remotely`].filter(Boolean).join(", ")}.</p>
          </div>
        </section>

        <section className="ab-row" aria-labelledby="ab-work">
          <h2 id="ab-work">Experience</h2>
          <ol className="ab-jobs">
            {(profile.experience || []).map((job) => (
              <li key={job.org + job.years}>
                <span>{job.years}</span>
                <div><h3>{job.org}</h3><p>{job.role}</p>{job.note && <p className="ab-note">{job.note}</p>}</div>
              </li>
            ))}
          </ol>
        </section>

        <section className="ab-row" aria-labelledby="ab-tools">
          <h2 id="ab-tools">Tools</h2>
          <p className="ab-tools">{(profile.skills || []).join(", ")}</p>
        </section>

        <section className="ab-row" aria-labelledby="ab-more">
          <h2 id="ab-more">More on Contra</h2>
          <ul className="ab-links">
            {(profile.caseStudies || caseStudies).map((study) => <li key={study.url}><a href={study.url} target="_blank" rel="noreferrer">{study.title}</a></li>)}
          </ul>
        </section>

        {profile.faq?.length > 0 && (
          <section className="ab-row" aria-labelledby="ab-faq">
            <h2 id="ab-faq">Questions</h2>
            <div className="ab-faq">{profile.faq.map((item) => <details key={item.q}><summary>{item.q}</summary><p>{item.a}</p></details>)}</div>
          </section>
        )}

        <section className="ab-row ab-contact" aria-labelledby="ab-contact">
          <h2 id="ab-contact">Contact</h2>
          <ul>{contacts.map(([label, url]) => <li key={label}><a href={url} target="_blank" rel="noreferrer">{label}</a></li>)}</ul>
        </section>
        <nav className="ab-next" aria-label="See the work">
          <TransitionLink to="/portfolio">3D</TransitionLink><TransitionLink to="/editorial">Social</TransitionLink><TransitionLink to="/sketches">Sketches</TransitionLink>
        </nav>
      </main>
    </>
  );
}
