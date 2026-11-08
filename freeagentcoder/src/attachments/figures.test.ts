import { describe, expect, it } from 'vitest';
import type { DeckSpec } from './deck';
import { figuresIn, unbackedFigures } from './figures';

/** What a real model printed for the weak and base cases, trimmed. */
const OUTPUT = {
    inputs: { house_price: 10000000, stamp_duty_rate: 0.05, registration_fee_rate: 0.01, transfer_duty_rate: 0.015, mf_return_base: 0.12 },
    registration_charges: { total: 750000 },
    scenarios: {
        base: { house: { future_value: 16105100, net_proceeds: 15435712.5 }, mf: { future_value: 17623416.8, net_proceeds: 16686114.7 }, advantage_mf: 1250402.2 },
        weak: { house: { future_value: 13382255.8, net_proceeds: 13075974 }, mf: { future_value: 14693280.8, net_proceeds: 14143620.7 }, advantage_mf: 1067646.7 },
    },
};

const deck = (slides: DeckSpec['slides']): DeckSpec => ({ path: 'a.pptx', title: 'House or fund', theme: 'analysis', slides });

describe('every figure on an analysis deck comes from its model', () => {
    it('reads money, crore and lakh, and percentages, and leaves ranges and estimates alone', () => {
        expect(figuresIn('₹1.25 Cr and ₹7.5 L, 12.5%', 1).map((f) => f.values[0])).toEqual([12500000, 750000, 12.5]);
        expect(figuresIn('~₹2-3 L, 1-2%', 1)).toEqual([]);
    });

    it('finds the figures the model never printed, and accepts its totals, gaps and shares', () => {
        const spec = deck([
            { layout: 'title', title: 'After all costs and taxes, the mutual fund leaves you ₹12.5 L ahead' },
            { layout: 'comparison', title: 'Day one', comparison: { columns: ['House', 'Fund'], rows: [{ label: 'Registration (7.5%)', values: ['₹7.50 L', '₹0'] }, { label: 'Stamp duty', values: ['5%', '—'] }] } },
            {
                layout: 'comparison',
                title: 'Three scenarios',
                comparison: { columns: ['Base', 'Weak'], rows: [{ label: 'House net', values: ['₹1.54 Cr', '₹1.25 Cr'] }, { label: 'Winner', values: ['MF by ₹12.5 L', 'House by ₹21 L'] }] },
            },
            { layout: 'kpis', title: 'Figures', kpis: [{ label: 'MF lead before tax', value: '₹3.1 Cr' }, { label: 'MF base, year 5', value: '₹1.76 Cr' }] },
        ]);
        expect(unbackedFigures(spec, OUTPUT).map((f) => `${f.slide}: ${f.text}`)).toEqual(['3: ₹1.25 Cr', '3: ₹21 L', '4: ₹3.1 Cr']);
    });
});
