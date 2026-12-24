/** Category buttons above a list of items: All, then each category there is. */
export default function Chips({ items, chosen, onChoose }) {
  const names = [...new Set(items.map((item) => item.category).filter(Boolean))].sort();
  if (names.length < 2) return null;
  return (
    <div className="desk-chips" role="group" aria-label="Category">
      {['', ...names].map((name) => (
        <button type="button" key={name || 'all'} className={chosen === name ? 'on' : undefined} aria-pressed={chosen === name} onClick={() => onChoose(name)}>
          {name || 'All'}
        </button>
      ))}
    </div>
  );
}
