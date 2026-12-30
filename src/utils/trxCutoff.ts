export interface TrxCutOffSetting {
  date: string; // Format: dd-mm-yyyy, e.g. "02-10-2026"
  time: string; // Format: hh:mm, e.g. "18:00"
  isManualOverride?: boolean;
}

export const LS_TRX_CUTOFF = 'si_pupuk_trx_cutoff_v1';
export const DEFAULT_TRX_CUTOFF: TrxCutOffSetting = {
  date: '02-10-2026',
  time: '18:00',
  isManualOverride: false,
};

export function parseTrxDate(
  dateStr?: string
): { dateObj: Date; hasTime: boolean; timeStr: string } | null {
  if (!dateStr || typeof dateStr !== 'string') return null;
  const clean = dateStr.trim();
  if (!clean) return null;

  let timeStr = '18:00';
  let hasTime = false;
  let datePart = clean;

  if (clean.includes('T')) {
    const parts = clean.split('T');
    datePart = parts[0];
    if (parts[1]) {
      const timeParts = parts[1].split(':');
      if (timeParts.length >= 2) {
        timeStr = `${timeParts[0].padStart(2, '0')}:${timeParts[1].padStart(2, '0')}`;
        hasTime = true;
      }
    }
  } else if (clean.includes(' ')) {
    const parts = clean.split(' ');
    datePart = parts[0];
    if (parts[1]) {
      const timeParts = parts[1].split(':');
      if (timeParts.length >= 2) {
        timeStr = `${timeParts[0].padStart(2, '0')}:${timeParts[1].padStart(2, '0')}`;
        hasTime = true;
      }
    }
  }

  let y = 0,
    m = 0,
    d = 0;
  const segs = datePart.split(/[-/.]/);
  if (segs.length === 3) {
    if (segs[0].length === 4) {
      // YYYY-MM-DD
      y = parseInt(segs[0], 10);
      m = parseInt(segs[1], 10) - 1;
      d = parseInt(segs[2], 10);
    } else {
      // DD-MM-YYYY
      d = parseInt(segs[0], 10);
      m = parseInt(segs[1], 10) - 1;
      y = segs[2].length === 2 ? 2000 + parseInt(segs[2], 10) : parseInt(segs[2], 10);
    }
  } else {
    return null;
  }

  if (isNaN(y) || isNaN(m) || isNaN(d) || y < 2000 || m < 0 || m > 11 || d < 1 || d > 31) {
    return null;
  }

  const dateObj = new Date(y, m, d);
  if (hasTime) {
    const [hh, mm] = timeStr.split(':').map((n) => parseInt(n, 10));
    if (!isNaN(hh) && !isNaN(mm)) {
      dateObj.setHours(hh, mm, 0, 0);
    }
  } else {
    dateObj.setHours(18, 0, 0, 0);
  }

  return { dateObj, hasTime, timeStr };
}

export function computeLatestTrxCutOff(
  kartuTaniRecords: { tglTebus?: string; tglInput?: string }[] = [],
  ipubersRecords: { tglTebus?: string; tglInput?: string }[] = []
): TrxCutOffSetting | null {
  let maxTime = 0;
  let maxResult: { dateObj: Date; hasTime: boolean; timeStr: string } | null = null;

  const allRecords = [...kartuTaniRecords, ...ipubersRecords];
  for (const r of allRecords) {
    const parsed = parseTrxDate(r.tglTebus || r.tglInput);
    if (parsed) {
      const t = parsed.dateObj.getTime();
      if (t > maxTime) {
        maxTime = t;
        maxResult = parsed;
      }
    }
  }

  if (maxResult) {
    const d = String(maxResult.dateObj.getDate()).padStart(2, '0');
    const m = String(maxResult.dateObj.getMonth() + 1).padStart(2, '0');
    const y = maxResult.dateObj.getFullYear();
    return {
      date: `${d}-${m}-${y}`,
      time: maxResult.hasTime ? maxResult.timeStr : '18:00',
      isManualOverride: false,
    };
  }

  return null;
}

export function getStoredTrxCutOff(): TrxCutOffSetting {
  if (typeof window === 'undefined') return { ...DEFAULT_TRX_CUTOFF };
  try {
    const raw = localStorage.getItem(LS_TRX_CUTOFF);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.date === 'string' && typeof parsed.time === 'string') {
        return {
          date: parsed.date || DEFAULT_TRX_CUTOFF.date,
          time: parsed.time || DEFAULT_TRX_CUTOFF.time,
          isManualOverride: Boolean(parsed.isManualOverride),
        };
      }
    }
  } catch {}
  return { ...DEFAULT_TRX_CUTOFF };
}

export function saveStoredTrxCutOff(setting: TrxCutOffSetting): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LS_TRX_CUTOFF, JSON.stringify(setting));
    window.dispatchEvent(new CustomEvent('si_pupuk_cutoff_changed', { detail: setting }));
  } catch {}
}

export async function fetchTrxCutOffFromServer(): Promise<TrxCutOffSetting | null> {
  try {
    const resp = await fetch('/api/settings/transaction-cutoff', { cache: 'no-store' });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data?.ok && data?.trxCutOff?.date) {
      saveStoredTrxCutOff(data.trxCutOff);
      return data.trxCutOff;
    }
  } catch {}
  return null;
}

export async function saveTrxCutOffToServer(
  setting: TrxCutOffSetting,
  userRole?: string
): Promise<boolean> {
  // Always update local cache first
  saveStoredTrxCutOff(setting);

  try {
    const resp = await fetch('/api/settings/transaction-cutoff', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: setting.date,
        time: setting.time,
        isManualOverride: setting.isManualOverride,
        userRole,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      return Boolean(data?.ok);
    }
  } catch {}
  return false;
}
