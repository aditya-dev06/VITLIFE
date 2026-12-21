export const SITE_ORIGIN = 'https://vitlife.vercel.app';

export const SEO_ROUTES = Object.freeze([
  {
    canonicalPath: '/',
    tab: 'dashboard',
    label: 'Home',
    changefreq: 'daily',
    priority: '1.0',
    title: 'VIT Life — VIT Bhopal Student Portal, PYQ Hub, Mess Menu & Timetable',
    description:
      'VIT Bhopal student portal with CAT-1/CAT-2/MTE/TEE PYQ papers, AI solver, daily mess menus, faculty cabins, VTOP timetable, CGPA calculator, events, clubs & marketplace.',
    keywords:
      'VIT Life, VIT Bhopal, VIT Bhopal student portal, VIT Bhopal PYQ, VIT Bhopal mess menu, VIT Bhopal faculty cabins, VIT Bhopal timetable, VIT Bhopal CGPA calculator',
    heading: 'VIT Life — Centralized VIT Bhopal Student Portal',
    summary:
      'Everything a VIT Bhopal student needs in one fast workspace: previous year question papers (PYQs), AI exam tutor, daily mess menu, faculty cabin numbers, VTOP timetable parser, attendance and GPA tools, campus events, clubs, and student buy-and-sell.',
    highlights: [
      'CAT-1, CAT-2, Mid-Term (MTE), and Term-End (TEE) question papers with instant search and Ask Me PYQ AI solver',
      'Live daily mess menus for Mayuri, JMB, CRCL/Rassense, Safal, AB Girls, Suthra, and Anchor mess halls',
      'Fast VIT Bhopal faculty cabin finder covering AB-1, AB-2, and Lab Complex offices',
      'VTOP timetable parser, 75% attendance calculator, and VIT S-to-F CGPA planner'
    ],
    faqs: [
      {
        q: 'What is VIT Life?',
        a: 'VIT Life is a free student-built campus portal for VIT Bhopal combining PYQ papers, AI exam solutions, live mess menus, faculty cabin lookup, timetable parsing, attendance/CGPA calculators, clubs, events, and a student marketplace.'
      },
      {
        q: 'Can I search VIT Bhopal PYQ papers and mess menus without logging in?',
        a: 'Yes. Public resources including the PYQ archive, daily mess menus, faculty cabin directory, events, clubs, opportunities, and academic calculators are directly accessible.'
      },
      {
        q: 'How do I find a professor cabin number at VIT Bhopal?',
        a: 'Open the Faculty Directory (/faculty-directory) and search by professor name, department, or block code such as AB-1 or AB-2.'
      }
    ]
  },
  {
    canonicalPath: '/pyq-hub',
    tab: 'community',
    label: 'PYQ Hub',
    changefreq: 'daily',
    priority: '0.95',
    title: 'VIT Bhopal PYQ Papers (CAT-1, CAT-2, MTE, TEE) & AI Solver',
    description:
      'Download and search VIT Bhopal previous year question papers (PYQs) for CSE, ECE, AIML, Cyber Security, Mechanical & Math with AI Vision OCR and step-by-step Ask Me PYQ solutions.',
    keywords:
      'VIT Bhopal PYQ, VIT Bhopal question papers, CAT-1 papers, CAT-2 papers, MTE papers, TEE papers, CSE2001 PYQ, MAT3002 PYQ, Ask Me PYQ',
    heading: 'VIT Bhopal PYQ Hub — Past Exam Papers & AI Solver',
    summary:
      'Browse and download verified CAT-1, CAT-2, Mid-Term (MTE), and Term-End (TEE) previous year question papers organized by VIT Bhopal course code, exam type, semester, and academic year.',
    highlights: [
      'Filter instantly by course code (e.g., CSE2001, MAT3002, ECE3004), exam type, or academic year',
      'Upload scanned exam papers or PDFs with automated AI Vision OCR metadata extraction',
      'Ask Me PYQ AI Tutor delivers step-by-step derivations, formula sheets, matrices, tables, and quiz practice'
    ],
    faqs: [
      {
        q: 'Which exam types are available in the VIT Bhopal PYQ Hub?',
        a: 'The archive covers CAT-1, CAT-2, Mid-Term (MTE), and Term-End Examination (TEE) papers across CSE, AIML, Cyber Security, Data Science, ECE, Mechanical, and Applied Sciences.'
      },
      {
        q: 'How do I search by course code?',
        a: 'Enter a course code like CSE2001 or MAT3002 in the search bar or use the dashboard quick finder to jump directly to matching papers.'
      }
    ]
  },
  {
    canonicalPath: '/mess-menu',
    tab: 'dashboard',
    label: 'Mess Menu',
    changefreq: 'daily',
    priority: '0.95',
    title: 'VIT Bhopal Mess Menu Today — Mayuri, JMB, CRCL, Safal & AB',
    description:
      'Live daily VIT Bhopal hostel mess menu for Boys Mess (Mayuri, JMB, CRCL/Rassense, Safal) and Girls Mess (AB, Mayuri, Suthra, Anchor). Check breakfast, lunch, snacks, and dinner.',
    keywords:
      'VIT Bhopal mess menu, VIT Bhopal mess menu today, Mayuri mess menu, JMB mess menu, CRCL mess menu, Safal mess menu, AB girls mess menu, Suthra mess, Anchor mess',
    heading: 'VIT Bhopal Daily Hostel Mess Menu',
    summary:
      'Check today’s breakfast, lunch, evening snacks, and dinner menus across all VIT Bhopal boys and girls hostel messes with automatic updates.',
    highlights: [
      'Boys Mess halls: Mayuri Boys Mess, JMB Boys Mess, CRCL (Rassense) Mess, and Safal Mess',
      'Girls Mess halls: AB Girls Mess, Mayuri Girls Mess, Suthra Mess, and Anchor Mess',
      'Clear Veg, Non-Veg, Special Mess, and daily meal-slot highlights synced from messmenu.me'
    ],
    faqs: [
      {
        q: 'Which VIT Bhopal mess menus are supported?',
        a: 'VIT Life displays live menus for Mayuri Boys, JMB Boys, CRCL/Rassense, Safal, AB Girls, Mayuri Girls, Suthra, and Anchor mess halls.'
      },
      {
        q: 'How often is the mess menu updated?',
        a: 'Menus are refreshed automatically from the live mess feed and cached for fast loading across mobile and desktop.'
      }
    ]
  },
  {
    canonicalPath: '/faculty-directory',
    tab: 'faculty',
    label: 'Faculty Directory',
    changefreq: 'weekly',
    priority: '0.95',
    title: 'VIT Bhopal Faculty Directory & Cabin Numbers (AB-1, AB-2)',
    description:
      'Search VIT Bhopal professors, faculty cabin numbers, academic blocks (AB-1, AB-2, Lab Complex), and departments instantly with the VIT Life Faculty Cabin Finder.',
    keywords:
      'VIT Bhopal faculty cabins, VIT Bhopal faculty directory, AB1 cabin numbers, AB2 cabin numbers, VIT Bhopal professor cabin',
    heading: 'VIT Bhopal Faculty Directory & Cabin Finder',
    summary:
      'Find any VIT Bhopal professor’s cabin number, academic block (AB-1, AB-2, or Lab Complex), floor, and department in seconds.',
    highlights: [
      'Instant search by faculty name, department, room number, or academic block',
      'Clean block decoding for AB-1 (Academic Block 1) and AB-2 (Academic Block 2)',
      'Works fast on mobile while walking between lectures and labs'
    ],
    faqs: [
      {
        q: 'How do I decode VIT Bhopal room numbers like AB02-126?',
        a: 'AB01 indicates Academic Block 1 and AB02 indicates Academic Block 2, followed by the room or cabin number.'
      }
    ]
  },
  {
    canonicalPath: '/events',
    tab: 'campus',
    label: 'Events',
    changefreq: 'daily',
    priority: '0.9',
    title: 'VIT Bhopal Events, Tech Fests, Hackathons & Workshops',
    description:
      'Discover upcoming VIT Bhopal campus events, AdVITya fest updates, club workshops, hackathons, seminars, and registration deadlines in one live calendar.',
    keywords:
      'VIT Bhopal events, AdVITya VIT Bhopal, VIT Bhopal hackathons, VIT Bhopal tech fest, VIT Bhopal workshops, campus events',
    heading: 'VIT Bhopal Campus Events & Fests',
    summary:
      'Track upcoming technical workshops, cultural fests, hackathons, guest lectures, and student competitions across VIT Bhopal with dates, venues, and registration links.',
    highlights: [
      'Pinned highlight events and chronological upcoming schedule',
      'Direct venue, time, club host, and registration deadline details',
      'Updated regularly by verified club managers and campus organizers'
    ]
  },
  {
    canonicalPath: '/clubs',
    tab: 'campus',
    label: 'Clubs',
    changefreq: 'weekly',
    priority: '0.85',
    title: 'VIT Bhopal Student Clubs, Societies & Recruitments',
    description:
      'Explore VIT Bhopal technical clubs, coding chapters, cultural societies, and active club recruitment drives with application links and social pages.',
    keywords:
      'VIT Bhopal clubs, VIT Bhopal technical clubs, VIT Bhopal recruitment, VIT Bhopal coding club, student chapters',
    heading: 'VIT Bhopal Clubs & Recruitments Directory',
    summary:
      'Browse active student-run technical, cultural, sports, and social clubs at VIT Bhopal along with open recruitment drives and application links.',
    highlights: [
      'Searchable directory across technical, cultural, and creative campus clubs',
      'Active recruitment listings with open roles, eligibility, and deadlines',
      'Official Instagram and LinkedIn links for verified clubs'
    ]
  },
  {
    canonicalPath: '/marketplace',
    tab: 'marketplace',
    label: 'Marketplace',
    changefreq: 'daily',
    priority: '0.85',
    title: 'VIT Bhopal Buy & Sell Marketplace — Books, Cycles & Gear',
    description:
      'Student-only VIT Bhopal buy and sell marketplace for textbooks, scientific calculators, bicycles, lab coats, electronics, and hostel essentials on campus.',
    keywords:
      'VIT Bhopal buy and sell, VIT Bhopal marketplace, used books VIT Bhopal, VIT Bhopal cycles, hostel essentials',
    heading: 'VIT Bhopal Student Buy & Sell Marketplace',
    summary:
      'Buy, sell, or pass along used engineering textbooks, calculators, bicycles, electronics, lab coats, and hostel supplies directly within the VIT Bhopal campus community.',
    highlights: [
      'Category filters, live listing counts, and saved/bookmarked items',
      'Item condition badges, hostel pickup locations, and built-in safety guidelines',
      'Verified student listings with privacy controls for phone numbers'
    ]
  },
  {
    canonicalPath: '/opportunities',
    tab: 'opportunities',
    label: 'Opportunities',
    changefreq: 'daily',
    priority: '0.9',
    title: 'VIT Bhopal Internships, Placements, Hackathons & GSoC Hub',
    description:
      'Curated software engineering internships, placement drives, open-source programs (GSoC, MLH), hackathons, and research fellowships for VIT Bhopal students.',
    keywords:
      'VIT Bhopal internships, VIT Bhopal placements, student hackathons, GSoC, software engineering internships India',
    heading: 'VIT Bhopal Opportunities & Internships Hub',
    summary:
      'Stay ahead on tech internships, off-campus placement roles, open-source fellowships, and national hackathons tailored for engineering students.',
    highlights: [
      'Continuously curated internship, fellowship, and hackathon announcements',
      'Direct application deadlines, eligibility notes, and official links',
      'Fast filtering by category and relevance for CS, ECE, and engineering branches'
    ]
  },
  {
    canonicalPath: '/timetable',
    tab: 'timetable',
    label: 'Timetable',
    changefreq: 'weekly',
    priority: '0.85',
    title: 'VIT Bhopal VTOP Timetable Parser & Weekly Class Schedule',
    description:
      'Paste and parse your VIT Bhopal VTOP timetable into a clean weekly schedule with live current and next class tracking, lab slots, and room reminders.',
    keywords:
      'VIT Bhopal timetable, VTOP timetable parser, VIT slot timetable, VIT Bhopal class schedule',
    heading: 'VIT Bhopal VTOP Timetable Parser & Tracker',
    summary:
      'Convert your raw VTOP slot table into a readable weekly schedule with instant live class detection, next-class alerts, and cloud sync.',
    highlights: [
      'Quickly paste directly from VTOP to organize theory and lab slots',
      'Live current-class and upcoming-class indicators on the dashboard',
      'Supports room numbers across AB-1, AB-2, and lab blocks'
    ]
  },
  {
    canonicalPath: '/toolkit',
    tab: 'toolkit',
    label: 'Attendance & GPA Toolkit',
    changefreq: 'weekly',
    priority: '0.9',
    title: 'VIT Bhopal 75% Attendance Calculator & CGPA / GPA Planner',
    description:
      'Calculate how many classes you can skip or must attend to maintain 75% attendance at VIT Bhopal, and plan semester GPA and CGPA on the S-to-F grade scale.',
    keywords:
      'VIT Bhopal attendance calculator, 75 percent attendance calculator, VIT Bhopal CGPA calculator, VIT GPA calculator',
    heading: 'VIT Bhopal Attendance Calculator & CGPA Planner',
    summary:
      'Plan your semester confidently with an exact 75% attendance safe-skip calculator and VIT S-to-F grade-scale GPA and CGPA simulator.',
    highlights: [
      'Per-subject attendance tracker showing exact classes to skip or attend',
      'Configurable target threshold (75% default, adjustable up to 100%)',
      'Real-time semester GPA and cumulative CGPA projection across credits'
    ],
    faqs: [
      {
        q: 'How does the VIT Bhopal 75% attendance calculator work?',
        a: 'Enter your attended and total classes per course to immediately see your current percentage and the exact number of classes you can miss or must attend to meet 75%.'
      }
    ]
  },
  {
    canonicalPath: '/student-chats',
    tab: 'chats',
    label: 'Student Chat',
    changefreq: 'daily',
    priority: '0.8',
    title: 'VIT Bhopal Student Chat, Batch Lounges & vitChat AI',
    description:
      'Join VIT Bhopal public student channels (#general, PYQ doubts, exam prep, placements, lost & found), batch lounges, and study discussions with vitChat AI.',
    keywords:
      'VIT Bhopal student chat, VIT Bhopal community, VIT Bhopal batch lounge, VIT Bhopal freshers group, vitChat AI',
    heading: 'VIT Bhopal Student Community & Live Chat',
    summary:
      'Collaborate with fellow VIT Bhopal students across topic channels, batch-specific lounges, study groups, and AI-assisted Q&A.',
    highlights: [
      'Dedicated channels for general updates, PYQ doubts, exam prep, buy & sell, placements, and lost & found',
      'Private batch lounges for 2023, 2024, 2025, and 2026 cohorts',
      'Real-time messaging with customizable dark and light chat wallpaper themes'
    ]
  },
  {
    canonicalPath: '/guide',
    tab: 'guide',
    label: 'Campus Guide',
    changefreq: 'weekly',
    priority: '0.75',
    title: 'VIT Bhopal Campus Guide — Hostels, Buses, Night Mess & Rules',
    description:
      'Practical VIT Bhopal student guide covering hostel blocks, night canteen timings, campus buses, health center hours, academic rules, and freshers essentials.',
    keywords:
      'VIT Bhopal campus guide, VIT Bhopal hostel rules, VIT Bhopal night mess, VIT Bhopal bus timings, VIT Bhopal freshers guide',
    heading: 'VIT Bhopal Campus Guide & Freshers Handbook',
    summary:
      'Key campus survival information for VIT Bhopal students and freshers, including hostel blocks, night mess options, transport routes, and academic rules.',
    highlights: [
      'Hostel block tips, night mess timings, and campus facilities overview',
      'Transportation routes, health center hours, and essential contacts',
      'Quick reference handbook for first-year and senior students'
    ]
  },
  {
    canonicalPath: '/terms',
    tab: null,
    label: 'Terms & Conditions',
    changefreq: 'monthly',
    priority: '0.4',
    title: 'Terms & Conditions | VIT Life — VIT Bhopal Student Portal',
    description:
      'Read the terms and conditions governing the use of the VIT Life student portal for VIT Bhopal University students.',
    keywords: 'VIT Life terms and conditions, VIT Bhopal portal terms',
    heading: 'Terms & Conditions — VIT Life',
    summary: 'Guidelines and acceptable-use terms for accessing VIT Life services and community features.',
    highlights: [
      'Student community standards and moderation policy',
      'Acceptable use of academic archives and AI study tools'
    ]
  },
  {
    canonicalPath: '/privacy',
    tab: null,
    label: 'Privacy Policy',
    changefreq: 'monthly',
    priority: '0.4',
    title: 'Privacy Policy | VIT Life — VIT Bhopal Student Portal',
    description:
      'Learn how VIT Life protects student data, session tokens, privacy preferences, and academic profile records for VIT Bhopal users.',
    keywords: 'VIT Life privacy policy, student data protection VIT Bhopal',
    heading: 'Privacy Policy — VIT Life',
    summary: 'Details on data handling, security controls, session management, and user privacy settings on VIT Life.',
    highlights: [
      'Granular controls for DM policy, online status, and phone visibility',
      'Exportable account data and multi-device session revocation'
    ]
  }
]);

export const SEO_ALIASES = Object.freeze({
  '/dashboard': '/',
  '/community': '/pyq-hub',
  '/cabins': '/faculty-directory',
  '/campus-life': '/events',
  '/recruitments': '/clubs',
  '/gpa-calculator': '/toolkit',
  '/attendance-calculator': '/toolkit'
});

const ROUTES_BY_PATH = new Map(SEO_ROUTES.map((route) => [route.canonicalPath, route]));

const PRIMARY_ROUTE_BY_TAB = Object.freeze({
  dashboard: '/',
  community: '/pyq-hub',
  faculty: '/faculty-directory',
  campus: '/events',
  marketplace: '/marketplace',
  opportunities: '/opportunities',
  timetable: '/timetable',
  toolkit: '/toolkit',
  chats: '/student-chats',
  guide: '/guide'
});

export function normalizePathname(pathname) {
  if (typeof pathname !== 'string' || !pathname.trim()) return '/';
  const clean = pathname.split('?')[0].split('#')[0].trim().toLowerCase();
  if (!clean || clean === '/') return '/';
  const withLead = clean.startsWith('/') ? clean : `/${clean}`;
  return withLead.endsWith('/') ? withLead.slice(0, -1) : withLead;
}

export function getSeoRouteByPath(pathname) {
  const norm = normalizePathname(pathname);
  const canonical = SEO_ALIASES[norm] || norm;
  return ROUTES_BY_PATH.get(canonical) || SEO_ROUTES[0];
}

export function getSeoRouteByTab(tab) {
  const path = PRIMARY_ROUTE_BY_TAB[tab] || '/';
  return ROUTES_BY_PATH.get(path) || SEO_ROUTES[0];
}

/**
 * Returns true for dedicated public content routes/aliases (excludes root `/` so
 * unsigned visitors on `/` still land on the Login page by default).
 */
export function isPublicContentPath(pathname) {
  const norm = normalizePathname(pathname);
  if (norm === '/' || norm === '/dashboard' || norm === '/terms' || norm === '/privacy') {
    return false;
  }
  const canonical = SEO_ALIASES[norm] || norm;
  return ROUTES_BY_PATH.has(canonical);
}

export function buildJsonLdGraph(route) {
  const target = route || SEO_ROUTES[0];
  const canonicalUrl = `${SITE_ORIGIN}${target.canonicalPath}`;

  const graph = [
    {
      '@type': 'Organization',
      '@id': `${SITE_ORIGIN}/#organization`,
      name: 'VIT Life',
      url: SITE_ORIGIN,
      logo: `${SITE_ORIGIN}/store_icon.png`
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE_ORIGIN}/#website`,
      url: SITE_ORIGIN,
      name: 'VIT Life',
      alternateName: ['VIT Bhopal Student Portal', 'VITLife'],
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      potentialAction: {
        '@type': 'SearchAction',
        target: `${SITE_ORIGIN}/pyq-hub?q={search_term_string}`,
        'query-input': 'required name=search_term_string'
      }
    },
    {
      '@type': 'WebApplication',
      '@id': `${SITE_ORIGIN}/#webapp`,
      name: 'VIT Life',
      alternateName: 'VIT Bhopal Student Portal',
      url: canonicalUrl,
      description: target.description,
      applicationCategory: 'EducationalApplication',
      operatingSystem: 'All',
      isAccessibleForFree: true,
      publisher: { '@id': `${SITE_ORIGIN}/#organization` }
    }
  ];

  const crumbs = [
    {
      '@type': 'ListItem',
      position: 1,
      name: 'VIT Life',
      item: `${SITE_ORIGIN}/`
    }
  ];
  if (target.canonicalPath !== '/') {
    crumbs.push({
      '@type': 'ListItem',
      position: 2,
      name: target.label,
      item: canonicalUrl
    });
  }
  graph.push({
    '@type': 'BreadcrumbList',
    itemListElement: crumbs
  });

  if (Array.isArray(target.faqs) && target.faqs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: target.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.a
        }
      }))
    });
  }

  return {
    '@context': 'https://schema.org',
    '@graph': graph
  };
}

function setMetaAttr(selector, attrName, attrValue, value) {
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', value);
}

export function applyClientSeoMeta(route) {
  if (typeof document === 'undefined' || !document.head) return;
  const target = route || SEO_ROUTES[0];
  const canonicalUrl = `${SITE_ORIGIN}${target.canonicalPath}`;

  document.title = target.title;
  setMetaAttr('meta[name="description"]', 'name', 'description', target.description);
  setMetaAttr('meta[name="keywords"]', 'name', 'keywords', target.keywords);
  setMetaAttr('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  setMetaAttr('meta[property="og:title"]', 'property', 'og:title', target.title);
  setMetaAttr('meta[property="og:description"]', 'property', 'og:description', target.description);
  setMetaAttr('meta[name="twitter:url"]', 'name', 'twitter:url', canonicalUrl);
  setMetaAttr('meta[name="twitter:title"]', 'name', 'twitter:title', target.title);
  setMetaAttr('meta[name="twitter:description"]', 'name', 'twitter:description', target.description);

  let canonicalLink = document.head.querySelector('link[rel="canonical"]');
  if (!canonicalLink) {
    canonicalLink = document.createElement('link');
    canonicalLink.setAttribute('rel', 'canonical');
    document.head.appendChild(canonicalLink);
  }
  canonicalLink.setAttribute('href', canonicalUrl);

  let ldScript = document.getElementById('vitlife-jsonld');
  if (!ldScript) {
    ldScript = document.createElement('script');
    ldScript.id = 'vitlife-jsonld';
    ldScript.type = 'application/ld+json';
    document.head.appendChild(ldScript);
  }
  ldScript.textContent = JSON.stringify(buildJsonLdGraph(target));
}
