// Written into each generated app by scripts/kit-gallery.ts as src/pages/Kit.tsx: every kit part, in the app's own look.
import { useState } from 'react';
import { Button, Card, Chips, DateStrip, EmptyState, Pill, RouteRow, Segmented, StatCard } from '../components/ui';
import { AreaChart, Donut, Gauge, KpiTile, MiniCalendar, RankedList, TaskList, ToggleRow } from '../components/widgets';
import { Action, Badge, Icon, PageHead, Panel } from '../components/desk';

type Category = 'rings' | 'chains' | 'coins' | 'bangles';

export function Kit() {
  const [chips, setChips] = useState<Category[]>(['rings']);
  const [range, setRange] = useState<'7d' | '30d' | '90d'>('30d');
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [whatsapp, setWhatsapp] = useState(true);
  const [tasks, setTasks] = useState([
    { id: '1', text: 'Restock 10 g gold coins', done: true },
    { id: '2', text: 'Send the GST invoice to Asha', done: false },
    { id: '3', text: 'Review bangle margins', done: false },
  ]);
  return (
    <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 md:px-8">
      <PageHead title="The kit" sub="Every part the agent builds pages from, in this project's own colours and fonts." action={<Action icon="plus">Main action</Action>} />
      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-4">
        <KpiTile label="Today's sales" value="₹61,524" note="2 bills" icon={<Icon name="billing" className="size-4.5" />} />
        <KpiTile label="Gross profit" value="₹6,232" note="After discounts" icon={<Icon name="trending-up" className="size-4.5" />} />
        <KpiTile label="In stock" value="87 pcs" note="9 products" icon={<Icon name="inventory" className="size-4.5" />} />
        <KpiTile label="Stock value" value="₹22.2L" note="At cost price" icon={<Icon name="tag" className="size-4.5" />} />
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Sales trend" sub="Daily billed value, last 7 days" aside={<Badge>7d</Badge>}>
          <AreaChart labels={['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']} series={[{ name: 'This week', values: [12, 18, 9, 24, 31, 22, 38] }, { name: 'Last week', values: [10, 14, 12, 18, 20, 19, 25] }]} />
        </Panel>
        <Panel title="By category" sub="Pieces in stock">
          <Donut parts={[{ name: 'Rings', value: 32 }, { name: 'Chains', value: 21 }, { name: 'Coins', value: 18 }, { name: 'Bangles', value: 16 }]} total="87" label="Pieces by category" />
        </Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Panel title="Margin goal"><Gauge value={72} unit="%" label="Average margin" /></Panel>
        <Panel title="This month"><MiniCalendar marked={[3, 8, 15, 21]} /></Panel>
        <Panel title="Top sellers">
          <RankedList items={[{ name: 'Lakshmi coin', value: 42 }, { name: 'Rope chain', value: 31 }, { name: 'Kada bangle', value: 22, note: '22 sold' }, { name: 'Stud earrings', value: 14 }]} />
        </Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Today" sub="What needs doing" aside={<Badge tone="detail">{tasks.filter((t) => !t.done).length}</Badge>}>
          <TaskList items={tasks} onToggle={(id) => setTasks((all) => all.map((t) => (t.id === id ? { ...t, done: !t.done } : t)))} />
        </Panel>
        <Panel title="Settings" sub="A switch row">
          <ToggleRow title="Send receipts on WhatsApp" note="The PDF goes to the customer's number" on={whatsapp} onChange={setWhatsapp} />
        </Panel>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <StatCard label="Repeat customers" value="38%" delta={4.2} trend={[22, 25, 24, 29, 31, 35, 38]} />
        <Card>
          <div className="grid gap-3">
            <Chips<Category> label="Category" options={[{ value: 'rings', label: 'Rings', count: 32 }, { value: 'chains', label: 'Chains', count: 21 }, { value: 'coins', label: 'Coins', count: 18 }, { value: 'bangles', label: 'Bangles', count: 16 }]} selected={chips} onToggle={(v) => setChips((all) => (all.includes(v) ? all.filter((x) => x !== v) : [...all, v]))} />
            <Segmented label="Range" options={[{ value: '7d', label: '7d' }, { value: '30d', label: '30d' }, { value: '90d', label: '90d' }]} value={range} onChange={setRange} />
          </div>
        </Card>
        <Card>
          <DateStrip value={day} onChange={setDay} />
        </Card>
      </div>
      <Card>
        <RouteRow from="Mumbai" to="Pune" fromNote="09:10" toNote="12:40" middle="3h 30m" price="₹1,240" action={<Button>Book</Button>} />
      </Card>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone="success">Paid</Pill>
        <Pill tone="warning">Low stock</Pill>
        <Pill tone="danger">Overdue</Pill>
        <Pill>Draft</Pill>
        <Button>Primary</Button>
        <Button quiet>Quiet</Button>
        <Action quiet icon="download">Download PDF</Action>
        <Action icon="send">Send on WhatsApp</Action>
        <Badge>12</Badge>
      </div>
      <EmptyState title="Nothing here yet" text="The first bill shows here once it is made." action={<Button>Make the first bill</Button>} />
    </div>
  );
}
