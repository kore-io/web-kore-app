/**
 * A imagem padrão do presente sem foto (G2 RN02; decisão 396(6)): um SVG neutro do próprio
 * bundle, que herda as cores do tema e é só decorativo (`alt` vazio, escondido do leitor).
 */
export function DefaultGiftImage({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 160 100"
      role="presentation"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMid slice"
    >
      <rect width="160" height="100" fill="currentColor" opacity="0.08" />
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.45"
      >
        <rect x="58" y="44" width="44" height="30" rx="3" />
        <path d="M54 36h52v8H54z" />
        <path d="M80 36v38" />
        <path d="M80 36c-6-12-20-12-20-4 0 5 12 4 20 4zM80 36c6-12 20-12 20-4 0 5-12 4-20 4z" />
      </g>
    </svg>
  );
}
