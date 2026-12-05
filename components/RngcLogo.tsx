import React from 'react'

export default function RngcLogo({ className = 'h-12 w-12' }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 220 250"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Royal Nairobi Golf Club Crest"
    >
      <path
        d="M26 22 C65 36, 95 28, 110 16 C125 28, 155 36, 194 22 L194 128 C194 176, 150 206, 110 222 C70 206, 26 176, 26 128 Z"
        fill="#0B2D5B"
        stroke="#C8A24B"
        strokeWidth={5}
      />
      <path
        d="M33 29 C68 41, 95 34, 110 23 C125 34, 152 41, 187 29 L187 127 C187 170, 146 198, 110 213 C74 198, 33 170, 33 127 Z"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth={1.8}
        opacity={0.85}
      />

      <g fill="#FFFFFF">
        <path d="M104 44 C95 44, 88 50, 88 58 C88 63, 91 66, 95 68 L91 74 C86 72, 79 68, 76 62 C73 57, 77 52, 82 54 C80 48, 73 48, 70 53 C67 59, 71 67, 79 73 L86 78 L84 96 C78 104, 73 114, 73 123 C73 127, 77 129, 81 127 L86 116 L91 128 C93 132, 99 131, 99 126 L96 108 L108 102 L117 118 L113 129 C112 133, 117 136, 121 132 L127 119 C129 114, 126 106, 121 100 L123 82 C129 77, 134 70, 134 62 C134 51, 121 44, 104 44 Z" />
        <path d="M88 83 L74 79 C70 78, 68 83, 72 86 L86 92 Z" />
        <path d="M122 92 C138 88, 146 74, 141 61 C139 56, 144 53, 147 57 C153 69, 145 92, 123 97 Z" />
      </g>

      <g stroke="#FFFFFF" strokeWidth={3.2} strokeLinecap="round">
        <line x1={68} y1={142} x2={148} y2={180} />
        <line x1={152} y1={142} x2={72} y2={180} />
      </g>
      <path d="M146 179 L159 182 C163 183, 163 188, 157 188 L143 184 Z" fill="#C8A24B" />
      <path d="M74 179 L61 182 C57 183, 57 188, 63 188 L77 184 Z" fill="#C8A24B" />

      <path
        d="M22 214 Q110 238 198 214 L192 234 Q110 254 28 234 Z"
        fill="#FFFFFF"
        stroke="#C8A24B"
        strokeWidth={2.5}
      />
      <text
        x={110}
        y={233}
        textAnchor="middle"
        fontFamily="Georgia, serif"
        fontSize={11.5}
        fontWeight={700}
        fill="#0B2D5B"
        letterSpacing={0.7}
      >
        ROYAL NAIROBI GOLF CLUB
      </text>
    </svg>
  )
}
