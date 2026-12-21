import { useRef } from 'react';
import Icon from '../../components/Icons';
import { useApp } from '../../context/AppContext';
import { uuid } from '../../utils/ids';
import { DOCUMENT_ACCEPT, DOCUMENT_TYPES, MAX_DOCUMENTS, MAX_DOCUMENT_BYTES } from '../constants';
import { formatBytes } from '../format';

const EXTENSIONS = DOCUMENT_ACCEPT.split(',');

// What a file most likely is, from its name; the user can change it.
const guessType = (name) => {
  if (/screen/i.test(name)) return 'Screener';
  if (/question|\bqre\b/i.test(name)) return 'Questionnaire';
  if (/brief|rfq|proposal/i.test(name)) return 'Project Brief';
  return 'Other';
};

/**
 * Documents attached while raising an order (screener, questionnaire, project brief...). `value` is a list of
 * { id, name, size, mime, type, file }; the files are stored when the order is raised.
 */
export default function OrderDocuments({ value, onChange, disabled }) {
  const { toast } = useApp();
  const input = useRef(null);
  const atMax = value.length >= MAX_DOCUMENTS;

  const add = (e) => {
    const picked = [...e.target.files];
    e.target.value = '';
    const next = [...value];
    const rejected = [];
    picked.forEach((file) => {
      const ext = `.${file.name.split('.').pop().toLowerCase()}`;
      if (!EXTENSIONS.includes(ext)) rejected.push(`${file.name} (file type not supported)`);
      else if (file.size > MAX_DOCUMENT_BYTES) rejected.push(`${file.name} (over ${formatBytes(MAX_DOCUMENT_BYTES)})`);
      else if (next.some((d) => d.name === file.name && d.size === file.size)) rejected.push(`${file.name} (already added)`);
      else if (next.length >= MAX_DOCUMENTS) rejected.push(`${file.name} (up to ${MAX_DOCUMENTS} documents)`);
      else next.push({ id: uuid(), name: file.name, size: file.size, mime: file.type, type: guessType(file.name), file });
    });
    if (rejected.length) toast('warning', `Not added: ${rejected.join(', ')}.`, { timeout: 7000 });
    if (next.length !== value.length) onChange(next);
  };

  return (
    <div className="dx-bid-documents">
      {value.length ? (
        <ul className="list-unstyled mb-2">
          {value.map((d) => (
            <li key={d.id} className="dx-bid-document">
              <Icon name="attachFile" size={15} />
              <span className="dx-bid-document-name" title={d.name}>
                {d.name} <span className="text-muted">{formatBytes(d.size)}</span>
              </span>
              <select
                className="form-control form-control-sm"
                value={d.type}
                onChange={(e) => onChange(value.map((x) => (x.id === d.id ? { ...x, type: e.target.value } : x)))}
                disabled={disabled}
                aria-label={`What ${d.name} is`}
              >
                {DOCUMENT_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <button
                type="button"
                className="close"
                onClick={() => onChange(value.filter((x) => x.id !== d.id))}
                disabled={disabled}
                title="Remove document"
                aria-label={`Remove ${d.name}`}
              >
                <span aria-hidden="true">&times;</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <input ref={input} type="file" multiple hidden accept={DOCUMENT_ACCEPT} onChange={add} aria-label="Upload documents" />
      <button
        type="button"
        className="btn btn-outline-secondary btn-sm"
        onClick={() => input.current.click()}
        disabled={disabled || atMax}
        title={atMax ? `Up to ${MAX_DOCUMENTS} documents` : undefined}
      >
        <Icon name="attachFile" size={15} className="mr-1" />
        Upload documents
      </button>
      <small className="text-muted d-block mt-1">
        PDF, Word, Excel, PowerPoint, CSV, text, image or ZIP, up to {formatBytes(MAX_DOCUMENT_BYTES)} each.
      </small>
    </div>
  );
}
