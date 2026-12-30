import { useState, useMemo } from 'react';
import { Check, RotateCcw, Settings, Target } from 'lucide-react';
import './VITBhopalGuide.css';

const GUIDE_CHECKLIST_KEY = 'vitlife_guide_checklist_v1';

const STRATEGY_BY_YEAR = [
  {
    maxSem: 2,
    heading: (s) => `First Year Foundation (Semester ${s})`,
    intro: 'Welcome to your academic journey! At this stage, your priority should be building an unshakeable foundation:',
    tips: [
      { id: 'y1_cgpa', title: 'Maintain High CGPA', text: 'Keep your grades above 8.5+. This ensures you bypass CGPA cutoffs for premium Tier-1 companies.' },
      { id: 'y1_py', title: 'Programming Basics', text: 'Master Python syntax and core object-oriented structures.' },
      { id: 'y1_math', title: 'Math Fundamentals', text: 'Pay close attention to Linear Algebra and Calculus courses—they are the direct pillars of machine learning.' },
    ],
  },
  {
    maxSem: 4,
    heading: (s) => `Second Year Acceleration (Semester ${s})`,
    intro: 'This is the most critical period to bridge the gap between academic theory and software engineering:',
    tips: [
      { id: 'y2_dsa', title: 'DSA & Problem Solving (CSE2002)', text: 'Set up your LeetCode profile and solve 2 problems daily. Coding assessments are the first filter for all placements.' },
      { id: 'y2_dbms', title: 'Relational Databases (CSE3001)', text: 'SQL is the most requested skill in data engineering. Master subqueries, indexes, and joins.' },
      { id: 'y2_oop', title: 'OOP Core', text: 'Build modular, readable code. Learn to separate your data manipulation logic from your software interfaces.' },
    ],
  },
  {
    maxSem: 6,
    heading: (s) => `Third Year Placement Preparation (Semester ${s})`,
    intro: "Placements and internship screening will start soon. It's time to refine your portfolio and focus on applications:",
    tips: [
      { id: 'y3_proj', title: 'Project Exhibitions', text: 'Use your Engineering Design or course project exhibitions to build working ML web applications (e.g. FastAPI / Streamlit).' },
      { id: 'y3_intern', title: 'Internship Prep', text: 'Revise classical ML models, bias-variance tradeoffs, and data visualization pipelines. Resume screenings look for end-to-end projects.' },
      { id: 'y3_lead', title: 'Club Leadership', text: 'Take up active roles in GDSC, ACM, or IEEE. Leading hackathon organization or workshops shows excellent soft skills.' },
    ],
  },
  {
    maxSem: 8,
    heading: (s) => `Fourth Year Placement & Thesis (Semester ${s})`,
    intro: 'Placements are in full swing. Keep your focus sharp and direct:',
    tips: [
      { id: 'y4_mlops', title: 'Deep Learning & MLOps', text: 'Move beyond simple notebooks. Understand model training monitoring, containerization (Docker), and deploying APIs (FastAPI).' },
      { id: 'y4_mock', title: 'Interview Sprints', text: 'Mock interview regularly. Practice explaining the mathematics behind algorithms (e.g. SVD, gradient descent) clearly.' },
      { id: 'y4_cap', title: 'Capstone Selection', text: 'Select a challenging project that solves a real-world problem or involves research-focused computational modeling.' },
    ],
  },
  {
    maxSem: 10,
    heading: (s) => `Fifth Year Master Capstone & Industry Transition (Semester ${s})`,
    intro: 'Your 5-year journey culminates in direct industrial research and career takeoff:',
    tips: [
      { id: 'y5_intern', title: '9-Month Capstone Internship', text: 'Maximize your industry internship by taking ownership of projects and aiming for a Pre-Placement Offer (PPO).' },
      { id: 'y5_thesis', title: 'M.Tech Research Thesis', text: 'Publish your novel findings in SCOPUS-indexed journals or IEEE conferences under SCSE faculty mentorship.' },
      { id: 'y5_adv', title: 'Advanced ML & Scientific Computing', text: 'Solidify your skills in deep learning, physics-informed neural networks (PINNs), or large-scale data engineering.' },
    ],
  },
];

const CORE_RESOURCE_TIPS = [
  { id: 'res_chapters', title: 'GDSC, ACM & IEEE Chapters', text: 'Join their AI/ML and competitive coding wings. These groups run local hackathons and workshops.' },
  { id: 'res_vtop', title: 'VTOP Portal Check', text: 'Maintain a CGPA of 8.5+ to remain eligible for premium Tier-1 companies during campus recruitment.' },
  { id: 'res_lib', title: 'Digital Library Access', text: 'Use your college credentials to download IEEE, ACM, and Springer research papers for your projects.' },
  { id: 'res_exhibit', title: 'Project Exhibitions', text: 'Use your Engineering Design or course project exhibitions to build working ML prototypes rather than static reports.' },
];

function loadChecklist() {
  try {
    const raw = localStorage.getItem(GUIDE_CHECKLIST_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

const VITBhopalGuide = ({
  isVitBhopal,
  userSemester = 1,
  userProgram = '',
  isAdmin = false,
  guideVisible = false,
  onToggleGuideVisibility,
}) => {
  const defaultSem = Math.min(10, Math.max(1, parseInt(userSemester, 10) || 1));
  const [previewSem, setPreviewSem] = useState(defaultSem);
  const [checkedMap, setCheckedMap] = useState(() => loadChecklist());

  const isIntegrated =
    userProgram.toLowerCase().includes('integrated') ||
    userProgram.toLowerCase().includes('m.tech') ||
    userProgram.toLowerCase().includes('bim');

  const activeStrategy = useMemo(() => {
    return STRATEGY_BY_YEAR.find((b) => previewSem <= b.maxSem) || STRATEGY_BY_YEAR[STRATEGY_BY_YEAR.length - 1];
  }, [previewSem]);

  const toggleMilestone = (id) => {
    setCheckedMap((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      if (!next[id]) delete next[id];
      try {
        localStorage.setItem(GUIDE_CHECKLIST_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage error */
      }
      return next;
    });
  };

  const resetProgress = () => {
    setCheckedMap({});
    try {
      localStorage.removeItem(GUIDE_CHECKLIST_KEY);
    } catch {
      /* ignore */
    }
  };

  const trackedIds = [...activeStrategy.tips.map((t) => t.id), ...CORE_RESOURCE_TIPS.map((t) => t.id)];
  const doneCount = trackedIds.filter((id) => Boolean(checkedMap[id])).length;
  const pct = trackedIds.length > 0 ? Math.round((doneCount / trackedIds.length) * 100) : 0;

  if (isVitBhopal) {
    return (
      <div>
        {isAdmin && (
          <div className="glass-panel" style={{ marginBottom: '2rem', padding: '1.25rem 1.5rem', background: 'hsla(var(--primary) / 0.08)', border: '1px solid hsla(var(--primary) / 0.3)', borderRadius: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <span style={{ fontSize: '0.9rem', fontWeight: '700', color: 'hsl(var(--text-primary))' }}>
                <Settings size={15} strokeWidth={1.75} style={{ verticalAlign: '-3px', marginRight: '0.4rem' }} />Admin Visibility Panel
              </span>
              <span style={{ fontSize: '0.78rem', color: 'hsl(var(--text-secondary))' }}>
                The Guide tab is currently {guideVisible ? 'visible to all students' : 'hidden from students'}.
              </span>
            </div>
            <button
              onClick={onToggleGuideVisibility}
              className="paper-btn"
              style={{
                width: 'auto',
                margin: 0,
                padding: '0.5rem 1rem',
                fontSize: '0.8rem',
                background: guideVisible ? 'rgba(239, 68, 68, 0.15)' : 'hsla(var(--primary) / 0.15)',
                border: guideVisible ? '1px solid rgba(239, 68, 68, 0.3)' : '1px solid hsla(var(--primary) / 0.3)',
                color: guideVisible ? '#ef4444' : 'hsl(var(--primary))',
                borderRadius: '8px',
                cursor: 'pointer',
                fontWeight: '600'
              }}
            >
              {guideVisible ? 'Hide Guide' : 'Show Guide'}
            </button>
          </div>
        )}

        <div className="section-header">
          <h1 className="section-title">VIT Bhopal Academic Guide</h1>
          <p className="section-subtitle">
            Strategic playbook tailored for your program: <strong>{userProgram || 'VIT Bhopal Student'}</strong>
          </p>
        </div>

        {/* Interactive Semester Preview Selector & Readiness Progress */}
        <div className="glass-panel guide-controls-card">
          <div className="guide-controls-top">
            <div className="guide-sem-pills" role="group" aria-label="Preview semester roadmap">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((sem) => (
                <button
                  key={sem}
                  type="button"
                  className={`guide-sem-pill ${previewSem === sem ? 'active' : ''}`}
                  onClick={() => setPreviewSem(sem)}
                  aria-pressed={previewSem === sem}
                >
                  Sem {sem}
                </button>
              ))}
            </div>
            {Object.keys(checkedMap).length > 0 && (
              <button type="button" className="guide-reset-btn" onClick={resetProgress}>
                <RotateCcw size={12} /> Reset Progress
              </button>
            )}
          </div>

          <div className="guide-progress-row">
            <div className="guide-progress-meta">
              <span>Semester {previewSem} Readiness</span>
              <strong>{doneCount} / {trackedIds.length} milestones completed ({pct}%)</strong>
            </div>
            <div className="guide-progress-track">
              <div className="guide-progress-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        </div>

        {/* Dynamic Semester Strategy Card with Checkable Milestones */}
        <div className="glass-panel guide-card" style={{ marginBottom: '2rem', borderLeft: '4px solid hsl(var(--primary))' }}>
          <span className="guide-badge" style={{ background: 'hsla(var(--primary) / 0.15)', color: 'hsl(var(--primary))' }}>
            <Target size={13} strokeWidth={1.75} style={{ verticalAlign: '-2px', marginRight: '0.35rem' }} />
            {previewSem === defaultSem ? `Active Strategy • Semester ${previewSem}` : `Previewing • Semester ${previewSem}`}
          </span>
          <h3>{activeStrategy.heading(previewSem)}</h3>
          <p>{activeStrategy.intro}</p>
          <ul className="guide-milestone-list">
            {activeStrategy.tips.map((tip) => {
              const done = Boolean(checkedMap[tip.id]);
              return (
                <li key={tip.id}>
                  <button
                    type="button"
                    className={`guide-milestone-item ${done ? 'done' : ''}`}
                    onClick={() => toggleMilestone(tip.id)}
                    aria-pressed={done}
                  >
                    <span className="guide-check-box" aria-hidden="true">
                      {done && <Check size={12} strokeWidth={3} />}
                    </span>
                    <span className="guide-milestone-text">
                      <strong>{tip.title}:</strong> {tip.text}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Overview Card */}
        <div className="glass-panel guide-card" style={{ marginBottom: '2rem' }}>
          <span className="guide-badge">{isIntegrated ? '5-Year Integrated Timeline' : '4-Year B.Tech Timeline'}</span>
          <h3>{isIntegrated ? 'The 5-Year M.Tech Timeline Edge' : 'The B.Tech Career Sprint'}</h3>
          <p>
            {isIntegrated
              ? 'As an Integrated M.Tech student, you have a unique timeline. While you spend 5 years in college, you undergo a massive 9-month capstone industry internship in your final year. The selection process for these internships begins in your 4th year. Therefore, having a strong, research-backed portfolio in Computational Modeling and AI by the end of your 3rd year is critical.'
              : 'As a B.Tech student, your roadmap is a 4-year sprint. Placement drives start at the beginning of your 4th year, meaning your summers after the 2nd and 3rd years are crucial for summer internships, open-source contributions, and building a stellar web dev and machine learning portfolio.'}
          </p>
        </div>

        {/* Grid of semesters */}
        <div className="guide-grid">
          <div className="glass-panel guide-card">
            <span className="guide-badge" style={{ color: 'hsl(var(--primary))' }}>Syllabus Alignment</span>
            <h3>Second Year Core Courses</h3>
            <p>Optimize your college grades while building data science skills by connecting your coursework to practical topics:</p>
            <ul className="guide-tips-list">
              <li className="guide-tip">
                <strong>Data Structures &amp; Algorithms (CSE2002):</strong> Essential for coding assessments. Solve problems on LeetCode/Hackerrank daily.
              </li>
              <li className="guide-tip">
                <strong>Database Management Systems (CSE3001):</strong> SQL is the most requested skill for Data Scientists. Master joins, indexing, and normalization.
              </li>
              <li className="guide-tip">
                <strong>Numerical Methods &amp; Scientific Computing:</strong> The mathematical core of Computational Science. Connect this to Numpy &amp; SciPy simulations.
              </li>
              <li className="guide-tip">
                <strong>Object-Oriented Programming (CSE2001):</strong> Writing production-ready ML code requires clean, modular OOP practices in Python or C++.
              </li>
            </ul>
          </div>

          <div className="glass-panel guide-card">
            <span className="guide-badge" style={{ color: 'hsl(var(--secondary))' }}>Campus Resources</span>
            <h3>VIT Bhopal Ecosystem</h3>
            <p>Leverage campus initiatives and technical communities to accelerate your learning and find teammates:</p>
            <ul className="guide-milestone-list">
              {CORE_RESOURCE_TIPS.map((tip) => {
                const done = Boolean(checkedMap[tip.id]);
                return (
                  <li key={tip.id}>
                    <button
                      type="button"
                      className={`guide-milestone-item ${done ? 'done' : ''}`}
                      onClick={() => toggleMilestone(tip.id)}
                      aria-pressed={done}
                    >
                      <span className="guide-check-box" aria-hidden="true">
                        {done && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className="guide-milestone-text">
                        <strong>{tip.title}:</strong> {tip.text}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        {/* Research & Publications Card */}
        <div className="glass-panel guide-card">
          <span className="guide-badge" style={{ color: 'hsl(var(--accent))' }}>Research-Oriented Growth</span>
          <h3>Publishing Research Papers</h3>
          <p>
            Because you will graduate with an M.Tech degree, publishing research is a powerful differentiator. It opens doors to premium research divisions at tech companies (like Microsoft Research, Google DeepMind, or IBM Research) and top-tier PhD programs.
          </p>
          <ul className="guide-tips-list" style={{ marginTop: '1rem' }}>
            <li className="guide-tip">
              Identify a niche subdomain in your 2nd or 3rd year, such as <strong>Physics-Informed Neural Networks (PINNs)</strong>, <strong>Bioinformatics</strong>, or <strong>Graph Neural Networks</strong>.
            </li>
            <li className="guide-tip">
              Approach professors in the School of Computing Science and Engineering (SCSE) who specialize in data analytics or numerical simulations.
            </li>
            <li className="guide-tip">
              Write survey papers or implement novel applications of existing ML architectures to real-world datasets, and aim to publish in SCOPUS-indexed journals or IEEE conferences.
            </li>
          </ul>
        </div>
      </div>
    );
  }

  // Else render Global Guide
  return (
    <div>
      <div className="section-header">
        <h1 className="section-title">DS &amp; AI Career Playbook</h1>
        <p className="section-subtitle">
          Global industry-readiness strategies for aspiring Data Scientists and Machine Learning Engineers.
        </p>
      </div>

      {/* Portfolio Strategy */}
      <div className="glass-panel guide-card" style={{ marginBottom: '2rem' }}>
        <span className="guide-badge" style={{ color: 'hsl(var(--secondary))' }}>Portfolio Construction</span>
        <h3>Building a Standout GitHub Portfolio</h3>
        <p>
          In Data Science and AI, recruiters prioritize working repositories over certificates. Your portfolio should include at least three end-to-end projects demonstrating complete data pipelines.
        </p>
        <ul className="guide-tips-list" style={{ marginTop: '1.25rem' }}>
          <li className="guide-tip">
            <strong>Clean Code Practice:</strong> Enforce PEP8 style guidelines, use clear variable names, and write comments explaining mathematical operations.
          </li>
          <li className="guide-tip">
            <strong>Excellent Readmes:</strong> Include clear instructions on how to install dependencies, run code, and interpret the final plots/metrics.
          </li>
          <li className="guide-tip">
            <strong>Open-Source Contributions:</strong> Contribute to libraries like Scikit-Learn, PyTorch, or Hugging Face. Fixing minor bugs or writing docs is a massive differentiator on your CV.
          </li>
        </ul>
      </div>

      {/* Grid of strategies */}
      <div className="guide-grid">
        <div className="glass-panel guide-card">
          <span className="guide-badge" style={{ color: 'hsl(var(--primary))' }}>Competitive Learning</span>
          <h3>Kaggle &amp; Hackathons</h3>
          <p>Gain practical experience by competing on platforms where real-world datasets are optimized:</p>
          <ul className="guide-tips-list">
            <li className="guide-tip">
              <strong>Kaggle Competitions:</strong> Focus on understanding feature engineering, cross-validation splits, and ensemble models (XGBoost, LightGBM).
            </li>
            <li className="guide-tip">
              <strong>Devpost Virtual Hackathons:</strong> Build functional applications using Generative AI (LLMs, RAG models, and agent architectures) during weekend sprints.
            </li>
            <li className="guide-tip">
              <strong>DrivenData (Social Good):</strong> Solve modeling challenges for humanitarian projects, showing your commitment to AI ethics and real-world impact.
            </li>
          </ul>
        </div>

        <div className="glass-panel guide-card">
          <span className="guide-badge" style={{ color: 'hsl(var(--accent))' }}>System Scale</span>
          <h3>MLOps &amp; Model Deployment</h3>
          <p>Transition from notebook scripts to production systems by mastering basic deployment tools:</p>
          <ul className="guide-tips-list">
            <li className="guide-tip">
              <strong>FastAPI / Flask:</strong> Wrap your scikit-learn or PyTorch models in endpoints that accept JSON payloads and return predictions.
            </li>
            <li className="guide-tip">
              <strong>Containerization (Docker):</strong> Ensure your environment runs consistently on any server by writing a Dockerfile for your model service.
            </li>
            <li className="guide-tip">
              <strong>Cloud Hosting:</strong> Deploy simple web applications on free tiers of Hugging Face Spaces or Koyeb to showcase live interactive demos.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
};

export default VITBhopalGuide;
