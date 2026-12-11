import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import { FORWARD_ATTR, QUOTE_ATTR, defaultQuoteAnchor, htmlFragment, sanitizeEmailHtml, textToHtml } from '../quoteEmail';

const TOOLS = [
  { cmd: 'bold', label: 'B', title: 'Bold (Ctrl+B)', className: 'font-weight-bold' },
  { cmd: 'italic', label: 'I', title: 'Italic (Ctrl+I)', className: 'font-italic' },
  { cmd: 'underline', label: 'U', title: 'Underline (Ctrl+U)', className: 'dx-rte-underline' },
  { cmd: 'insertUnorderedList', label: '• List', title: 'Bulleted list' },
  { cmd: 'insertOrderedList', label: '1. List', title: 'Numbered list' },
];

const hasText = (node) => (node.textContent || '').trim() !== '' || Boolean(node.querySelector?.('table, img'));

// The editor itself and a forwarded email hold blocks; a quote is placed between their blocks.
const isContainer = (node, root) => node === root || (node.nodeType === 1 && node.hasAttribute(FORWARD_ATTR));

// Inserts `frag` at `range` inside `root`: the paragraph holding the cursor is split there, so the quote sits
// between the text before and after the cursor (an empty paragraph is replaced). A cursor inside a table puts
// the quote after the table, which is never split.
const insertAtRange = (root, range, frag) => {
  const nodes = [...frag.childNodes];
  if (isContainer(range.startContainer, root)) {
    range.startContainer.insertBefore(frag, range.startContainer.childNodes[range.startOffset] || null);
    return nodes;
  }
  let block = range.startContainer;
  while (block.parentNode && !isContainer(block.parentNode, root)) block = block.parentNode;
  if (block.nodeType !== 1 || block.tagName === 'TABLE' || block.querySelector('table')) {
    block.after(frag);
    return nodes;
  }
  const tail = document.createRange();
  tail.setStart(range.startContainer, range.startOffset);
  tail.setEnd(block, block.childNodes.length);
  const rest = tail.extractContents();
  block.after(frag);
  if (hasText(rest)) {
    const after = block.cloneNode(false);
    after.append(rest);
    nodes[nodes.length - 1].after(after);
  }
  // An empty paragraph is replaced, except a first one: it stays as the line to write above the quote.
  if (!hasText(block) && block.previousElementSibling) block.remove();
  return nodes;
};

/**
 * Small rich-text editor for email bodies. It keeps the HTML exactly as given (inline styles, bgcolor,
 * rowspan…), which the email tables need, and reports every edit through onChange(html).
 * The ref exposes insertQuote(html): replaces the existing quote block, else inserts at the cursor
 * (or above the sign-off when the editor was never focused).
 */
const RichTextEditor = forwardRef(function RichTextEditor({ id, value, onChange, invalid, label = 'Message', minHeight = 300 }, ref) {
  const el = useRef(null);
  const saved = useRef(null);

  useLayoutEffect(() => {
    if (el.current && el.current.innerHTML !== value) el.current.innerHTML = value;
  }, [value]);

  // Remember the last cursor position inside the editor; toolbar buttons and "Insert Quote" use it.
  useEffect(() => {
    const onSelection = () => {
      const sel = document.getSelection();
      if (!sel || !sel.rangeCount || !el.current) return;
      const r = sel.getRangeAt(0);
      if (el.current.contains(r.startContainer)) saved.current = r.cloneRange();
    };
    document.addEventListener('selectionchange', onSelection);
    return () => document.removeEventListener('selectionchange', onSelection);
  }, []);

  const emit = () => onChange(el.current.innerHTML);

  const restoreSelection = () => {
    el.current.focus();
    const sel = document.getSelection();
    if (saved.current && el.current.contains(saved.current.startContainer)) {
      sel.removeAllRanges();
      sel.addRange(saved.current);
    }
  };

  useImperativeHandle(ref, () => ({
    insertQuote(html) {
      const root = el.current;
      if (!root) return;
      const frag = htmlFragment(html);
      const existing = root.querySelector(`[${QUOTE_ATTR}]`);
      let inserted = [...frag.childNodes];
      if (existing) existing.replaceWith(frag);
      else if (saved.current && root.contains(saved.current.startContainer)) inserted = insertAtRange(root, saved.current, frag);
      else {
        const anchor = defaultQuoteAnchor(root);
        if (anchor) anchor.before(frag);
        else root.append(frag);
      }
      saved.current = null;
      emit();
      inserted[0]?.scrollIntoView?.({ block: 'nearest' });
    },
    // Puts the cursor at the very start (the empty note line of a forward).
    focusStart() {
      const root = el.current;
      if (!root) return;
      root.focus();
      const r = document.createRange();
      r.selectNodeContents(root.firstElementChild || root);
      r.collapse(true);
      const sel = document.getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    },
  }));

  const exec = (cmd) => {
    restoreSelection();
    document.execCommand(cmd, false, null);
    emit();
  };

  // Pasted content is sanitised; plain text keeps its line breaks.
  const onPaste = (e) => {
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    e.preventDefault();
    document.execCommand('insertHTML', false, html ? sanitizeEmailHtml(html) : textToHtml(text));
  };

  return (
    <div className={`dx-rte ${invalid ? 'is-invalid' : ''}`}>
      <div className="dx-rte-toolbar" role="toolbar" aria-label="Formatting">
        {TOOLS.map((t) => (
          <button
            key={t.cmd}
            type="button"
            className={`btn btn-light btn-sm ${t.className || ''}`}
            title={t.title}
            aria-label={t.title}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec(t.cmd)}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        id={id}
        ref={el}
        className="dx-rte-area"
        style={{ minHeight }}
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label={label}
        aria-invalid={invalid || undefined}
        spellCheck
        onInput={emit}
        onPaste={onPaste}
        onFocus={() => document.execCommand('defaultParagraphSeparator', false, 'p')}
      />
    </div>
  );
});

export default RichTextEditor;
