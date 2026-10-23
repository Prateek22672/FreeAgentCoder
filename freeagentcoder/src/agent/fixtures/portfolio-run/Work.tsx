import { Card, Badge, Button } from '../ui';

interface Project {
  id: string;
  title: string;
  description: string;
  image?: string;
  tags: string[];
  link?: string;
  github?: string;
  featured?: boolean;
}

const PROJECTS: Project[] = [
  {
    id: '1',
    title: 'Nexus Dashboard',
    description: 'A real-time analytics platform for distributed teams. Built with React, TypeScript, and WebSocket connections for live data synchronization across multiple workspaces.',
    tags: ['React', 'TypeScript', 'WebSockets', 'Node.js'],
    link: '#',
    github: '#',
    featured: true,
  },
  {
    id: '2',
    title: 'Velocity CI/CD',
    description: 'Automated deployment pipeline with zero-downtime deployments, intelligent caching, and built-in rollback capabilities. Reduces deployment time by 78%.',
    tags: ['Go', 'Docker', 'Kubernetes', 'AWS'],
    link: '#',
    github: '#',
    featured: true,
  },
  {
    id: '3',
    title: 'Prism Design System',
    description: 'A comprehensive component library with 60+ accessible components, design tokens, and dark mode support. Used by 12+ production applications.',
    tags: ['React', 'Storybook', 'Design Tokens', 'CSS-in-JS'],
    link: '#',
    github: '#',
    featured: false,
  },
  {
    id: '4',
    title: 'Echo Real-time Chat',
    description: 'End-to-end encrypted messaging application with group chats, file sharing, and voice messages. Built with React Native and Expo.',
    tags: ['React Native', 'Expo', 'WebRTC', 'Encryption'],
    link: '#',
    github: '#',
    featured: false,
  },
  {
    id: '5',
    title: 'Atlas CLI Tool',
    description: 'Developer productivity tool for project scaffolding, dependency management, and automated code generation. 5k+ weekly downloads on npm.',
    tags: ['Node.js', 'CLI', 'Open Source', 'TypeScript'],
    link: '#',
    github: '#',
    featured: false,
  },
  {
    id: '6',
    title: 'Lumina E-commerce',
    description: 'Headless commerce platform with real-time inventory, dynamic pricing, and A/B testing framework. Processes $2M+ in monthly transactions.',
    tags: ['Next.js', 'PostgreSQL', 'GraphQL', 'Stripe'],
    link: '#',
    github: '#',
    featured: true,
  },
];

export function Work() {
  return (
    <section className="section" id="work" aria-labelledby="work-heading">
      <div className="container">
        {/* Section Header */}
        <div className="max-w-3xl mb-16 lg:mb-20 reveal">
          <p className="section-kicker mb-4">Selected Work</p>
          <h2 id="work-heading" className="display-3 font-display text-white mb-6">
            Projects that matter
          </h2>
          <p className="body-lg">
            A collection of products, platforms, and tools built for teams and users who care about craft.
          </p>
        </div>

        {/* Projects Grid */}
        <div className="grid-auto-fit" role="list" aria-label="Projects">
          {PROJECTS.map((project, index) => (
            <article
              key={project.id}
              className="reveal"
              style={{ transitionDelay: `${(index + 1) * 100}ms` }}
              role="listitem"
            >
              <Card variant="elevated" interactive>
                <div className="p-6 lg:p-8">
                  {/* Featured Badge */}
                  {project.featured && (
                    <Badge variant="accent" size="sm" className="mb-4">
                      Featured
                    </Badge>
                  )}

                  {/* Project Content */}
                  <h3 className="text-2xl lg:text-3xl font-display font-bold text-white mb-3 tracking-tight">
                    {project.title}
                  </h3>
                  <p className="body-base mb-6 line-clamp-3">
                    {project.description}
                  </p>

                  {/* Tags */}
                  <div className="flex flex-wrap gap-2 mb-6" role="list" aria-label="Technologies">
                    {project.tags.map((tag) => (
                      <Badge key={tag} variant="muted" size="sm" role="listitem">
                        {tag}
                      </Badge>
                    ))}
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap gap-3 pt-4 border-t border-[#1A1A1A]">
                    {project.link && (
                      <Button variant="ghost" size="sm" href={project.link}>
                        View Project
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                          <polyline points="15 3 21 3 21 9" />
                          <line x1="10" y1="14" x2="21" y2="3" />
                        </svg>
                      </Button>
                    )}
                    {project.github && (
                      <Button variant="secondary" size="sm" href={project.github}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M12 0C5.374 0 0 5.373 0 12c0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576C20.566 21.797 24 17.3 24 12c0-6.627-5.373-12-12-12z" />
                        </svg>
                        Code
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            </article>
          ))}
        </div>

        {/* View All Projects CTA */}
        <div className="mt-16 text-center reveal" style={{ transitionDelay: '400ms' }}>
          <Button variant="secondary" size="lg">
            View All Projects
          </Button>
        </div>
      </div>
    </section>
  );
}