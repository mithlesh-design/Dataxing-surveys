import { useCallback, useMemo, useState } from 'react';
import { validateSurvey } from '../components/surveys/form/validation';

const clone = (v) => JSON.parse(JSON.stringify(v));

// Survey form state shared by the Create page and the workspace Setup/Markets tabs:
// draft vs saved baseline (dirty/reset), touched tracking, validation and server-side field errors.
export default function useSurveyForm(initial = null) {
  const [base, setBase] = useState(initial);
  const [form, setForm] = useState(initial ? clone(initial) : null);
  const [touched, setTouched] = useState({});
  const [showAll, setShowAll] = useState(false);
  const [serverError, setServerError] = useState(null);

  const validation = useMemo(() => (form ? validateSurvey(form) : { fields: {}, children: {}, count: 0 }), [form]);
  const dirty = useMemo(() => !!form && JSON.stringify(form) !== JSON.stringify(base), [form, base]);

  const set = useCallback((key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setServerError((e) => (e?.field === key ? null : e));
  }, []);

  const setChild = useCallback(
    (code, patch) => setForm((f) => ({ ...f, children: f.children.map((c) => (c.code === code ? { ...c, ...patch } : c)) })),
    [],
  );

  const setChildren = useCallback((updater) => setForm((f) => ({ ...f, children: updater(f.children) })), []);

  const touch = useCallback((path) => setTouched((t) => (t[path] ? t : { ...t, [path]: true })), []);

  const errorAt = (path) => {
    if (path.startsWith('child.')) {
      const [, code, key] = path.split('.');
      return validation.children[code]?.[key] || '';
    }
    return validation.fields[path] || '';
  };

  const err = (path, always = false) => {
    if (serverError?.field === path) return serverError.message;
    return always || showAll || touched[path] ? errorAt(path) : '';
  };

  // Replace baseline + draft (after load or save). Without an argument, reverts to the baseline.
  const reset = useCallback(
    (next) => {
      const target = next === undefined ? base : next;
      if (next !== undefined) setBase(next);
      setForm(target ? clone(target) : null);
      setTouched({});
      setShowAll(false);
      setServerError(null);
    },
    [base],
  );

  // Error counts split the way the screens are split: project-level fields vs markets.
  const setupErrorCount = Object.keys(validation.fields).filter((k) => k !== 'countries').length;
  const marketErrorCount =
    (validation.fields.countries ? 1 : 0) + Object.values(validation.children).reduce((n, e) => n + Object.keys(e).length, 0);

  return {
    form,
    set,
    setChild,
    setChildren,
    touch,
    err,
    validation,
    dirty,
    reset,
    showAll,
    revealAll: () => setShowAll(true),
    serverError,
    setServerError,
    setupErrorCount,
    marketErrorCount,
  };
}
