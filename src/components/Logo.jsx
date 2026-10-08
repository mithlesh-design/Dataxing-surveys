// Vector recreation of the DataXing "DX" mark. To use the official artwork instead,
// drop it in /public and swap this component for <img src="/dx-logo.avif" alt="DataXing" />.
export default function Logo({ compact = false }) {
  if (compact) {
    return (
      <svg viewBox="0 0 80 46" width="34" height="20" role="img" aria-label="DataXing">
        <LogoMark />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 80 66" width="81" height="67" role="img" aria-label="DataXing">
      <LogoMark />
      <text
        x="40"
        y="60"
        textAnchor="middle"
        fill="#e11d25"
        fontFamily="Mulish, sans-serif"
        fontSize="13"
        fontWeight="600"
        letterSpacing="0.2"
      >
        DataXing
      </text>
    </svg>
  );
}

function LogoMark() {
  return (
    <g fill="#e11d25">
      <path
        fillRule="evenodd"
        d="M4 4h20l12 12v14L24 42H4V26h9v8h8l6-6V18l-6-6h-8v8H4z"
      />
      <path d="M38 4h11l9 13 9-13h11L63.5 23 78 42H67l-9-13-9 13H38l14.5-19z" />
    </g>
  );
}
