import React from 'react';

export interface FarmerHarvestLoaderProps {
  label?: string;
  progress?: number;
  compact?: boolean;
  overlay?: boolean;
}

/** Lightweight shared loader: CSS-only pipebar, no illustration or image assets. */
export const FarmerHarvestLoader: React.FC<FarmerHarvestLoaderProps> = ({
  label = 'Memuat data...',
  progress,
  compact = false,
  overlay = false,
}) => {
  const percent = typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : null;
  const pipeCount = 16;
  const filled = percent === null ? 0 : Math.round((percent / 100) * pipeCount);

  return (
    <div
      className={`farmer-harvest-loader ${compact ? 'farmer-harvest-loader--compact' : ''} ${overlay ? 'farmer-harvest-loader--overlay' : ''}`}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="farmer-harvest-label">{label}</div>
      <div className="farmer-harvest-pipebar" aria-hidden="true">
        {Array.from({ length: pipeCount }, (_, index) => (
          <span
            key={index}
            className={`farmer-harvest-pipe ${percent === null ? 'is-indeterminate' : index < filled ? 'is-filled' : ''}`}
          />
        ))}
      </div>
      {percent !== null && <div className="farmer-harvest-percent">{Math.round(percent)}%</div>}
      {percent === null && <span className="farmer-harvest-hint">Mohon tunggu sebentar</span>}
    </div>
  );
};
