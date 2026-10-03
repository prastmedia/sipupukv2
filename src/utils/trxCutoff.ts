export interface TrxCutOffSetting {
  date: string; // Format: dd-mm-yyyy, e.g. "01-10-2026"
  time: string; // Format: hh:mm, e.g. "23:59"
}

export const LS_TRX_CUTOFF = 'si_pupuk_trx_cutoff_v1';
export const DEFAULT_TRX_CUTOFF: TrxCutOffSetting = {
  date: '02-10-2026',
  time: '18:00',
};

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
    const resp = await fetch('/api/single-db/cutoff', { cache: 'no-store' });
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
    const resp = await fetch('/api/single-db/cutoff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        date: setting.date,
        time: setting.time,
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
