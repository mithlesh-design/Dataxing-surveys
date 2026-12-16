import { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';

/**
 * Textarea with no length limit that grows with its text (from `rows` lines up), so long entries stay readable
 * without a scrollbar. Takes the usual textarea props.
 */
const AutoTextarea = forwardRef(function AutoTextarea({ value, rows = 1, className = '', style, ...props }, ref) {
  const inner = useRef(null);

  const setRef = useCallback(
    (el) => {
      inner.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    el.style.height = 'auto';
    // scrollHeight leaves out the borders; add them back so the last line is not clipped.
    const borders = el.offsetHeight - el.clientHeight;
    el.style.height = `${el.scrollHeight + borders}px`;
  }, [value]);

  return <textarea ref={setRef} rows={rows} value={value} className={`dx-autotextarea ${className}`} style={style} {...props} />;
});

export default AutoTextarea;
