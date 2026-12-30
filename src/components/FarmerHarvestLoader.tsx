import React from 'react';

export interface FarmerHarvestLoaderProps {
  label?: string;
  progress?: number;
  compact?: boolean;
  overlay?: boolean;
}

export const FarmerHarvestLoader: React.FC<FarmerHarvestLoaderProps> = ({
  label = 'Memuat data...',
  progress,
  compact = false,
  overlay = false,
}) => {
  const percent = typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : null;
  const pipeCount = 18;
  const filled = percent === null ? null : Math.round((percent / 100) * pipeCount);

  return (
    <div
      className={`farmer-harvest-loader ${compact ? 'farmer-harvest-loader--compact' : ''} ${overlay ? 'farmer-harvest-loader--overlay' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="farmer-harvest-scene" aria-hidden="true">
        <svg viewBox="0 0 240 132" className="farmer-harvest-svg">
          <defs>
            <linearGradient id="fieldSoil" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#a16207" />
              <stop offset="1" stopColor="#713f12" />
            </linearGradient>
          </defs>
          <path d="M10 112 Q60 101 120 112 T230 112 L230 128 L10 128Z" fill="url(#fieldSoil)" opacity=".18" />
          <path d="M20 116 Q65 108 110 116 T220 116" fill="none" stroke="#a16207" strokeWidth="3" strokeLinecap="round" opacity=".35" />
          <g className="harvest-plant harvest-plant--one" transform="translate(48 0)">
            <path d="M0 112 Q-2 91 0 68 M0 91 Q-15 80 -18 68 M0 83 Q15 73 19 59" fill="none" stroke="#15803d" strokeWidth="4" strokeLinecap="round" />
            <path d="M-18 68 Q-7 67 0 82 M19 59 Q8 60 0 75" fill="#4ade80" />
            <path d="M-4 65 Q-10 52 -4 42 Q5 51 0 65 M2 61 Q9 48 16 48 Q15 61 2 68" fill="#eab308" />
          </g>
          <g className="harvest-plant harvest-plant--two" transform="translate(188 0)">
            <path d="M0 112 Q-2 91 0 68 M0 91 Q-15 80 -18 68 M0 83 Q15 73 19 59" fill="none" stroke="#15803d" strokeWidth="4" strokeLinecap="round" />
            <path d="M-18 68 Q-7 67 0 82 M19 59 Q8 60 0 75" fill="#4ade80" />
            <path d="M-4 65 Q-10 52 -4 42 Q5 51 0 65 M2 61 Q9 48 16 48 Q15 61 2 68" fill="#eab308" />
          </g>
          <g className="farmer-worker">
            <path d="M91 59 Q105 48 120 57 L134 79 L115 91 L99 76Z" fill="#0f766e" />
            <path d="M111 82 L96 103 L78 108" fill="none" stroke="#1e3a8a" strokeWidth="9" strokeLinecap="round" />
            <path d="M128 81 L144 101 L160 104" fill="none" stroke="#1e3a8a" strokeWidth="9" strokeLinecap="round" />
            <path d="M78 108 L69 112 M160 104 L169 110" stroke="#78350f" strokeWidth="7" strokeLinecap="round" />
            <path d="M98 66 Q83 57 78 75 L67 91" fill="none" stroke="#d97706" strokeWidth="7" strokeLinecap="round" />
            <circle cx="119" cy="43" r="12" fill="#d99a66" />
            <path d="M105 40 Q108 25 124 28 Q136 30 134 40Z" fill="#b45309" />
            <path d="M102 40 Q119 34 138 40" fill="none" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
            <path d="M67 90 L55 108" stroke="#92400e" strokeWidth="3" strokeLinecap="round" />
            <path d="M51 107 L60 111" stroke="#92400e" strokeWidth="4" strokeLinecap="round" />
          </g>
          <g className="harvest-sparkles" fill="#eab308">
            <path d="M28 32 l3 7 7 3-7 3-3 7-3-7-7-3 7-3Z" />
            <path d="M210 28 l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
          </g>
        </svg>
        <div className="farmer-harvest-season" aria-hidden="true">
          <span className="season-plant">TANAM</span>
          <span className="season-grow">TUMBUH</span>
          <span className="season-harvest">PANEN</span>
        </div>
      </div>
      <div className="farmer-harvest-label">{label}</div>
      <div className="farmer-harvest-pipebar" aria-hidden="true">
        {Array.from({ length: pipeCount }, (_, index) => (
          <span
            key={index}
            className={`farmer-harvest-pipe ${percent === null ? 'is-indeterminate' : index < (filled || 0) ? 'is-filled' : ''}`}
            style={percent === null ? { animationDelay: `${index * 70}ms` } : undefined}
          />
        ))}
      </div>
      {percent !== null && <div className="farmer-harvest-percent">{Math.round(percent)}%</div>}
    </div>
  );
};
