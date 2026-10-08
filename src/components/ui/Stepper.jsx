// Horizontal step navigation for multi-step pages. Steps stay clickable so users can jump back and forth.
export default function Stepper({ steps, active, onSelect }) {
  const activeIndex = steps.findIndex((s) => s.key === active);
  return (
    <ol className="dx-stepper" aria-label="Progress">
      {steps.map((s, i) => {
        const state = s.key === active ? 'active' : i < activeIndex ? 'done' : 'todo';
        return (
          <li key={s.key} className={`dx-step dx-step-${state}`}>
            <button type="button" onClick={() => onSelect(s.key)} aria-current={s.key === active ? 'step' : undefined}>
              <span className="dx-step-index">{state === 'done' && !s.errors ? '✓' : i + 1}</span>
              <span className="dx-step-label">{s.label}</span>
              {s.errors ? (
                <span className="badge badge-pill badge-danger ml-1" title={`${s.errors} field(s) need attention`}>
                  {s.errors}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
