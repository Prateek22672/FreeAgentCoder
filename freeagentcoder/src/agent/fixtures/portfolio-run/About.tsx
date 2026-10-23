import { Badge } from '../ui';

interface Experience {
  role: string;
  company: string;
  period: string;
  description: string;
  highlights: string[];
}

interface SkillCategory {
  category: string;
  skills: string[];
}

const EXPERIENCE: Experience[] = [
  {
    role: 'Senior Frontend Engineer',
    company: 'Vercel',
    period: '2022 — Present',
    description: 'Leading the development of next-generation developer tools and frameworks. Working on core Next.js features, Turbopack, and the Vercel platform.',
    highlights: [
      'Architected and shipped Turbopack integration reducing build times by 60%',
      'Led the App Router migration guide used by 100k+ developers',
      'Mentored 5 engineers across distributed teams',
    ],
  },
  {
    role: 'Frontend Engineer',
    company: 'Stripe',
    period: '2020 — 2022',
    description: 'Built and maintained Stripe\'s dashboard and developer-facing products. Focused on performance, accessibility, and developer experience.',
    highlights: [
      'Redesigned the Dashboard navigation serving 2M+ users',
      'Built the Elements React SDK with 99.9% uptime',
      'Improved Core Web Vitals across all products by 40%',
    ],
  },
  {
    role: 'Software Engineer',
    company: 'Airbnb',
    period: '2018 — 2020',
    description: 'Worked on the guest experience team building search, discovery, and booking flows. Contributed to the internal design system.',
    highlights: [
      'Launched the new search experience to 150M+ users',
      'Built accessible date picker component adopted company-wide',
      'Reduced bundle size by 30% through code splitting',
    ],
  },
];

const SKILL_CATEGORIES: SkillCategory[] = [
  {
    category: 'Frontend',
    skills: ['React', 'TypeScript', 'Next.js', 'Vue.js', 'Svelte', 'CSS Modules', 'Tailwind CSS', 'Styled Components'],
  },
  {
    category: 'Backend',
    skills: ['Node.js', 'Go', 'PostgreSQL', 'Redis', 'GraphQL', 'REST APIs', 'WebSockets', 'Serverless'],
  },
  {
    category: 'Tools & Infra',
    skills: ['Git', 'Docker', 'Kubernetes', 'AWS', 'Vercel', 'GitHub Actions', 'Vite', 'Webpack', 'Turborepo'],
  },
  {
    category: 'Testing & Quality',
    skills: ['Vitest', 'Playwright', 'React Testing Library', 'ESLint', 'Prettier', 'TypeScript Strict', 'Husky'],
  },
];

export function About() {
  return (
    <section className="section" id="about" aria-labelledby="about-heading">
      <div className="container">
        {/* Section Header */}
        <div className="max-w-3xl mb-16 lg:mb-20 reveal">
          <p className="section-kicker mb-4">About Me</p>
          <h2 id="about-heading" className="display-3 font-display text-white mb-6">
            Building for the web
          </h2>
          <p className="body-lg">
            I'm a senior frontend engineer with 7+ years of experience crafting performant, accessible, and delightful user experiences. Currently at Vercel working on the future of web development.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-12 lg:gap-16">
          {/* Experience Timeline */}
          <div className="reveal">
            <h3 className="text-xl font-semibold text-white mb-8 tracking-tight">Experience</h3>
            <div className="space-y-10 relative">
              {/* Timeline line */}
              <div className="absolute left-3 top-0 bottom-0 w-[1px] bg-[#1A1A1A]" aria-hidden="true" />
              
              {EXPERIENCE.map((exp, index) => (
                <article key={exp.role} className="relative pl-10">
                  {/* Timeline dot */}
                  <div
                    className="absolute left-[-7px] top-1 w-10 h-10 flex items-center justify-center"
                    aria-hidden="true"
                  >
                    <div
                      className={`
                        w-3 h-3 rounded-full border-2 border-[#1A1A1A]
                        ${index === 0 ? 'bg-white' : 'bg-black'}
                      `}
                    />
                  </div>
                  
                  <div className="card-elevated p-6">
                    <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 mb-3">
                      <h4 className="text-lg font-semibold text-white">{exp.role}</h4>
                      <time className="text-sm font-mono text-[#444262] whitespace-nowrap" dateTime={exp.period}>
                        {exp.period}
                      </time>
                    </div>
                    <p className="text-[#83829A] font-medium mb-3">{exp.company}</p>
                    <p className="body-sm mb-4">{exp.description}</p>
                    <ul className="space-y-2" role="list">
                      {exp.highlights.map((highlight, i) => (
                        <li key={i} className="flex items-start gap-3 body-sm">
                          <span className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-[#312651] mt-2" aria-hidden="true" />
                          {highlight}
                        </li>
                      ))}
                    </ul>
                  </div>
                </article>
              ))}
            </div>
          </div>

          {/* Skills */}
          <div className="reveal" style={{ transitionDelay: '200ms' }}>
            <h3 className="text-xl font-semibold text-white mb-8 tracking-tight">Skills & Technologies</h3>
            <div className="space-y-8">
              {SKILL_CATEGORIES.map((cat) => (
                <div key={cat.category} className="card-elevated p-6">
                  <h4 className="text-sm font-medium uppercase tracking-widest text-[#444262] mb-4">
                    {cat.category}
                  </h4>
                  <div className="flex flex-wrap gap-2" role="list" aria-label={`${cat.category} skills`}>
                    {cat.skills.map((skill) => (
                      <Badge key={skill} variant="default" size="sm" role="listitem">
                        {skill}
                      </Badge>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}