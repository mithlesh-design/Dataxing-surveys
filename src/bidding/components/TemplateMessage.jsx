import { useRef, useState } from 'react';
import { PLACEHOLDERS, linesToText, standardTemplate, templateErrors, templateSections, textToLines } from '../templates';

// The text of each section of `sections` ({ [key]: lines }) for its text area.
const textsOf = (key, sections) => {
  const std = standardTemplate(key);
  return Object.fromEntries((std?.sections || []).map((s) => [s.key, linesToText(sections?.[s.key] || [], s.list)]));
};

/**
 * Editable wording of a template-based email (point 17: customise the text, keep the format). One text area per
 * section (paragraphs separated by a blank line; one bullet per line in a list section), the placeholders it can use
 * as buttons that insert them, and what is wrong with it. The greeting, the table, the signature and the email trail
 * are added by the system. `onChange(sections, errors)` gets the lines of each section.
 */
export default function TemplateMessage({ templateKey, initial, onChange, disabled = false, idPrefix = 'tpl', rows = 6, showHelp = true }) {
  const std = standardTemplate(templateKey);
  const [texts, setTexts] = useState(() => textsOf(templateKey, initial || templateSections(templateKey)));
  const refs = useRef({});
  if (!std) return null;

  const sectionsOf = (t) => Object.fromEntries(std.sections.map((s) => [s.key, textToLines(t[s.key], s.list)]));
  const errors = templateErrors(templateKey, sectionsOf(texts));

  const update = (next) => {
    setTexts(next);
    const sections = sectionsOf(next);
    onChange?.(sections, templateErrors(templateKey, sections));
  };

  const insert = (sectionKey, token) => {
    const el = refs.current[sectionKey];
    const value = texts[sectionKey] || '';
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const next = `${value.slice(0, start)}{${token}}${value.slice(end)}`;
    update({ ...texts, [sectionKey]: next });
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + token.length + 2;
      el.setSelectionRange(pos, pos);
    });
  };

  const general = [errors.required, errors.unknown].filter(Boolean);

  return (
    <div className="dx-tpl-message">
      {std.sections.map((s) => (
        <div key={s.key} className="form-group mb-2">
          <div className="d-flex align-items-end justify-content-between flex-wrap">
            <label htmlFor={`${idPrefix}-${s.key}`} className="dx-mini-label mb-1">
              {s.label}
              {s.list ? <span className="text-muted"> (one bullet per line)</span> : <span className="text-muted"> (blank line between paragraphs)</span>}
            </label>
            <div className="dx-tpl-tokens" role="group" aria-label={`Insert a placeholder into ${s.label}`}>
              {std.placeholders.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`btn btn-sm dx-tpl-token ${std.required.includes(p) ? 'dx-tpl-token-required' : ''}`}
                  title={`${PLACEHOLDERS[p]?.label || p}${std.required.includes(p) ? ' (required)' : ''}`}
                  onClick={() => insert(s.key, p)}
                  disabled={disabled}
                >
                  {`{${p}}`}
                </button>
              ))}
            </div>
          </div>
          <textarea
            id={`${idPrefix}-${s.key}`}
            ref={(el) => {
              refs.current[s.key] = el;
            }}
            className={`form-control form-control-sm dx-tpl-text ${errors[s.key] ? 'is-invalid' : ''}`}
            rows={s.list ? Math.max(4, (texts[s.key] || '').split('\n').length) : rows}
            value={texts[s.key] || ''}
            onChange={(e) => update({ ...texts, [s.key]: e.target.value })}
            disabled={disabled}
          />
          {errors[s.key] ? <div className="invalid-feedback d-block">{errors[s.key]}</div> : null}
        </div>
      ))}
      {general.length ? (
        <div className="alert alert-danger small py-2 mb-2" role="alert">
          {general.join(' ')}
        </div>
      ) : null}
      {showHelp ? (
        <small className="text-muted d-block">
          Placeholders in braces are filled in when the email is sent. The greeting, the signature and the email trail are added automatically, in the standard
          format.
        </small>
      ) : null}
    </div>
  );
}

export const hasTemplateErrors = (errors) => Object.keys(errors || {}).length > 0;
