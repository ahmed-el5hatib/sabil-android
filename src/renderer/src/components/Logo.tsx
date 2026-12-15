/** The mark: سَبِيل in Ruq'ah, gold on a navy tile, with the rule beneath it. */
export default function Logo({ size = 40 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="سبيل">
      <rect
        x="1.4"
        y="1.4"
        width="97.2"
        height="97.2"
        rx="20.5"
        fill="#14213D"
        stroke="rgba(244, 237, 225, 0.18)"
        strokeWidth="1"
      />
      <text
        x="50"
        y="56"
        textAnchor="middle"
        fontFamily="Aref Ruqaa"
        fontSize="40"
        fill="#C9A227"
        stroke="#C9A227"
        strokeWidth="0.5"
        paintOrder="stroke"
      >
        سبيل
      </text>
      <rect x="38" y="70" width="24" height="1.5" rx="0.75" fill="#C9A227" />
    </svg>
  )
}
