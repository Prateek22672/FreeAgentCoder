import { Navigation, Hero, Work, About, Contact, Footer } from './components/sections';

function App() {
  return (
    <>
      <Navigation />
      <main id="main-content">
        <Hero
          name="Alex Chen"
          title="Senior Frontend Engineer"
          description="Building accessible, performant, and delightful web experiences. Specializing in React, TypeScript, and design systems."
          ctaText="View Work"
          ctaHref="#work"
          secondaryCtaText="Get in Touch"
          secondaryCtaHref="#contact"
        />
        <Work />
        <About />
        <Contact />
      </main>
      <Footer />
    </>
  );
}

export default App;