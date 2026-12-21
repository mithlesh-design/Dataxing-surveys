import { useRef, useState } from 'react';

// An HTML email exactly as its recipient sees it, in a sandboxed frame (no scripts) as tall as the email.
export default function EmailFrame({ html, title }) {
  const frame = useRef(null);
  const [height, setHeight] = useState(420);
  const fit = () => {
    const doc = frame.current?.contentDocument;
    if (doc) setHeight(doc.documentElement.scrollHeight + 2);
  };
  return <iframe ref={frame} title={title} className="dx-bid-preview-frame" sandbox="allow-same-origin" srcDoc={html} style={{ height }} onLoad={fit} />;
}
