import React from 'react';

export interface FarmerHarvestLoaderProps { label?: string; progress?: number; compact?: boolean; overlay?: boolean; userName?: string; }

/** Lightweight shared loader with CSS-only orbit animation. */
export const FarmerHarvestLoader: React.FC<FarmerHarvestLoaderProps> = ({ label = 'Memuat data...', progress, compact = false, overlay = false, userName }) => {
  const percent = typeof progress === 'number' ? Math.max(0, Math.min(100, progress)) : null;
  return (
    <div className={`farmer-harvest-loader ${compact ? 'farmer-harvest-loader--compact' : ''} ${overlay ? 'farmer-harvest-loader--overlay' : ''}`} role="status" aria-live="polite" aria-label={label}>
      <div className="farmer-harvest-orbit" aria-hidden="true"><span className="farmer-harvest-orbit-core" /><span className="farmer-harvest-orbit-dot farmer-harvest-orbit-dot--one" /><span className="farmer-harvest-orbit-dot farmer-harvest-orbit-dot--two" /><span className="farmer-harvest-orbit-dot farmer-harvest-orbit-dot--three" /></div>
      {userName && <div className="farmer-harvest-welcome">Selamat Datang, {userName}</div>}
      <div className="farmer-harvest-label">{label}</div>
      {percent !== null && <><div className="farmer-harvest-percent">{Math.round(percent)}%</div><div className="farmer-harvest-track" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div></>}
      {overlay && <div className="farmer-harvest-hint">Database sedang dimuat. Silakan tunggu sampai 100%.<strong>Jangan tutup atau refresh halaman selama proses berlangsung.</strong></div>}
      {!overlay && percent === null && <span className="farmer-harvest-hint">Mohon tunggu sebentar</span>}
    </div>
  );
};
