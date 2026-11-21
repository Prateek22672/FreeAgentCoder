// Written into each generated app by scripts/kit-gallery.ts as src/pages/Sections.tsx: the landing sections, in the app's look.
import { Comparison, CtaPanel, FeatureBento, Pricing, Steps, Testimonials } from '../components/sections';

export function Sections() {
  return (
    <div className="grid gap-4">
      <FeatureBento
        eyebrow="What it does"
        title="Everything the shop runs on, in one place"
        features={[
          { title: 'Stock that counts itself', text: 'Every sale takes the pieces off the shelf, and low stock shows before it runs out.' },
          { title: 'Bills in seconds', text: 'Pick the pieces, apply the discount, and the GST invoice is ready.' },
          { title: 'Margins you set once', text: 'A default margin, one per category, and a product’s own when it needs one.' },
          { title: 'Receipts on WhatsApp', text: 'The PDF goes to the customer’s number with one press.' },
        ]}
      />
      <Steps title="How it works" steps={[{ title: 'Add your stock', text: 'Name, weight, cost price and how many.' }, { title: 'Make a bill', text: 'Pick pieces, the price follows your margins.' }, { title: 'Send the receipt', text: 'A clean invoice, on WhatsApp.' }]} />
      <Pricing
        title="Plans"
        sub="Start free, pay when the shop grows."
        plans={[
          { name: 'Starter', price: '₹0', per: '/month', note: 'For one counter', points: ['100 products', 'Bills and PDFs'], action: { label: 'Start free', to: '/' } },
          { name: 'Shop', price: '₹499', per: '/month', note: 'For a busy shop', points: ['Unlimited products', 'WhatsApp receipts', 'Margins by category'], action: { label: 'Choose Shop', to: '/' }, popular: true },
          { name: 'Chain', price: '₹1,499', per: '/month', note: 'For several branches', points: ['Branches', 'Staff accounts', 'Reports'], action: { label: 'Talk to us', to: '/' } },
        ]}
      />
      <Comparison plans={['Starter', 'Shop', 'Chain']} rows={[{ label: 'Products', values: ['100', 'Unlimited', 'Unlimited'] }, { label: 'WhatsApp receipts', values: [false, true, true] }, { label: 'Branches', values: ['1', '1', 'Up to 10'] }]} />
      <Testimonials
        title="What shop owners say"
        quotes={[
          { text: 'Billing used to take ten minutes a customer. Now it is one.', name: 'Ravi K.', role: 'Jeweller, Vizag' },
          { text: 'I finally know my stock value at cost, every morning.', name: 'Meena S.', role: 'Owner, Pune' },
          { text: 'Customers like getting the receipt on WhatsApp.', name: 'Arjun P.', role: 'Manager, Hyderabad' },
        ]}
      />
      <CtaPanel title="Ready to run the shop from one screen?" sub="Set up in an afternoon." action={{ label: 'Get started', to: '/' }} />
    </div>
  );
}
