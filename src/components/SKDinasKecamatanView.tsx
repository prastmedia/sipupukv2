import React, { useEffect, useMemo, useState } from 'react';
import { Check, ClipboardList, Save } from 'lucide-react';
import type { AlokasiSKDinas } from '../utils/skDinasStorage';
import {
  findAlokasiSKDinasForKecamatan,
  getStoredAlokasiSKDinasList,
  upsertAlokasiSKDinasInList,
  hasMonthlySkForKecamatan,
  cleanWilayahKey,
} from '../utils/skDinasStorage';
import { incrementPendingMariaDbPush, saveSingleDatabaseToDB } from '../utils/dbStorage';
import { getStoredMonthlySkRows, saveStoredMonthlySkRows } from '../utils/skDinasMonthly';
import { read, utils, writeFile } from 'xlsx';
import { normalizeFertilizerName, normalizeSkMonth, normalizeSkMonthlyRow, getSkRowTotal, SK_DINAS_MONTHS, emptyMonthlyValues, type AlokasiSKDinasBulanan } from '../utils/skDinasMonthly';

interface WilayahOption {
  namaKabupaten: string;
  namaKecamatan: string;
}

interface Props {
  registeredWilayah: WilayahOption[];
  initialKabupaten?: string;
}

type SkMonthlyDraft = AlokasiSKDinasBulanan;
const monthlyRowId = (row: Pick<SkMonthlyDraft, 'kabupaten' | 'idDistributor' | 'kodeKec' | 'jenisPupuk' | 'tahun'>) =>
  [row.tahun, row.kabupaten, row.idDistributor, row.kodeKec, row.jenisPupuk].map((v) => String(v || '').trim().toLocaleLowerCase('id-ID')).join('::');

const parseSkMonthlyWorkbook = async (file: File, fallbackKabupaten: string, registeredWilayah: WilayahOption[]): Promise<SkMonthlyDraft[]> => {
  const buffer = await file.arrayBuffer();
  const workbook = read(buffer, { type: 'array', cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('Sheet pertama tidak ditemukan.');
  const data = utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (!data.length) throw new Error('File Excel tidak berisi baris data.');
  const canonicalHeader = (raw: string): string => {
    const header = raw.trim().toUpperCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ');
    const month = normalizeSkMonth(header);
    if (month) return month;
    const aliases: Record<string, string> = {
      'NAMA KABUPATEN': 'KABUPATEN', 'KAB': 'KABUPATEN',
      'ID DISTRIBUTOR': 'ID DISTRIBUTOR', 'ID DIST': 'ID DISTRIBUTOR', 'KODE DISTRIBUTOR': 'ID DISTRIBUTOR',
      'NAMA DISTRIBUTOR': 'DISTRIBUTOR',
      'KODE KECAMATAN': 'KODE KEC', 'KODE KEC': 'KODE KEC', 'KODE KEC.': 'KODE KEC',
      'NAMA KECAMATAN': 'KECAMATAN', 'KECAMATAN': 'KECAMATAN',
      'JENIS PUPUK': 'JENIS PUPUK', 'TAHUN': 'TAHUN', 'TOTAL': 'TOTAL',
    };
    return aliases[header] || header;
  };
  const required = ['KABUPATEN','ID DISTRIBUTOR','DISTRIBUTOR','KECAMATAN','JENIS PUPUK',...SK_DINAS_MONTHS];
  const headers = Object.keys(data[0] || {}).map(canonicalHeader);
  const missing = required.filter((header) => !headers.includes(header));
  if (missing.length) throw new Error('Header Excel belum sesuai. Kolom wajib yang belum ditemukan: ' + missing.join(', ') + '. Kolom TOTAL dan KODE KEC bersifat opsional.');
  const yearFromFile = Number(file.name.match(/20\d{2}/)?.[0]) || new Date().getFullYear();
  const parseNumber = (value: unknown) => {
    if (typeof value === 'number') return value;
    const text = String(value ?? '').trim();
    if (!text) return 0;
    const normalized = text.includes(',') && text.includes('.')
      ? (text.lastIndexOf(',') > text.lastIndexOf('.') ? text.replace(/\./g, '').replace(',', '.') : text.replace(/,/g, ''))
      : text.includes(',') ? text.replace(',', '.') : text;
    return Number(normalized);
  };
  return data.map((raw, index) => {
    const values = Object.fromEntries(Object.entries(raw).map(([key, value]) => [canonicalHeader(String(key)), value]));
    const bulan = emptyMonthlyValues();
    for (const month of SK_DINAS_MONTHS) {
      const value = parseNumber(values[month]);
      if (!Number.isFinite(value) || value < 0) throw new Error(`Nilai ${month} pada baris ${index + 2} tidak valid.`);
      bulan[month] = value;
    }
    const rawKabupaten = String(values.KABUPATEN || fallbackKabupaten).trim();
    const matchedKabupaten = registeredWilayah.find((item) => cleanWilayahKey(item.namaKabupaten) === cleanWilayahKey(rawKabupaten))?.namaKabupaten;
    const kabupaten = matchedKabupaten || (fallbackKabupaten && cleanWilayahKey(rawKabupaten) === cleanWilayahKey(fallbackKabupaten) ? fallbackKabupaten : rawKabupaten);
    const distributor = String(values.DISTRIBUTOR || '').trim();
    const idDistributor = String(values['ID DISTRIBUTOR'] || '').trim();
    const kodeKec = String(values['KODE KEC'] || '').trim();
    const rawKecamatan = String(values.KECAMATAN || '').trim();
    const matchedKecamatan = registeredWilayah.find((item) =>
      cleanWilayahKey(item.namaKabupaten) === cleanWilayahKey(kabupaten) &&
      cleanWilayahKey(item.namaKecamatan) === cleanWilayahKey(rawKecamatan)
    )?.namaKecamatan;
    const kecamatan = matchedKecamatan || rawKecamatan;
    const jenisPupuk = normalizeFertilizerName(values['JENIS PUPUK']);
    if (!kabupaten || !idDistributor || !distributor || !kecamatan || !jenisPupuk) {
      throw new Error(`Identitas data wajib belum lengkap pada baris ${index + 2}.`);
    }
    const tahun = Number(values.TAHUN) || yearFromFile;
    const declaredTotal = values.TOTAL === undefined || values.TOTAL === '' ? null : parseNumber(values.TOTAL);
    const calculatedTotal = SK_DINAS_MONTHS.reduce((sum, month) => sum + bulan[month], 0);
    if (declaredTotal !== null && (!Number.isFinite(declaredTotal) || Math.abs(declaredTotal - calculatedTotal) > 0.001)) {
      throw new Error(`TOTAL pada baris ${index + 2} tidak sama dengan penjumlahan Januari–Desember.`);
    }
    const row: SkMonthlyDraft = {
      id: monthlyRowId({ kabupaten, idDistributor, kodeKec, jenisPupuk, tahun }),
      kabupaten, idDistributor, distributor, kodeKec, kecamatan, jenisPupuk,
      tahun, bulan, total: 0,
    };
    return normalizeSkMonthlyRow(row);
  }).filter(Boolean);
};

type FertilizerField = 'urea' | 'npk' | 'npkFormula' | 'organik' | 'za' | 'sp36' | 'organikCair';

const FERTILIZERS: Array<{ key: FertilizerField; label: string; unit: string }> = [
  { key: 'urea', label: 'Urea', unit: 'Kg' },
  { key: 'npk', label: 'NPK Phonska', unit: 'Kg' },
  { key: 'npkFormula', label: 'NPK Formula', unit: 'Kg' },
  { key: 'organik', label: 'Organik', unit: 'Kg' },
  { key: 'za', label: 'ZA', unit: 'Kg' },
  { key: 'sp36', label: 'SP-36', unit: 'Kg' },
  { key: 'organikCair', label: 'Organik Cair', unit: 'L' },
];

const rowKey = (kabupaten: string, kecamatan: string) =>
  `${kabupaten.trim().toLocaleLowerCase('id-ID')}::${kecamatan.trim().toLocaleLowerCase('id-ID')}`;

const emptyEntry = (kabupaten: string, kecamatan: string): AlokasiSKDinas => ({
  kabupaten,
  kecamatan,
  tahun: new Date().getFullYear(),
  urea: 0,
  npk: 0,
  npkFormula: 0,
  organik: 0,
  za: 0,
  sp36: 0,
  organikCair: 0,
  statusSK: '',
});

export const SKDinasKecamatanView: React.FC<Props> = ({
  registeredWilayah,
  initialKabupaten = '',
}) => {
  const kabupatenList = useMemo(
    () => Array.from(new Set(registeredWilayah.map((item) => item.namaKabupaten).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'id')),
    [registeredWilayah]
  );
  const [selectedKabupaten, setSelectedKabupaten] = useState(initialKabupaten || kabupatenList[0] || '');
  const [skDinasList, setSkDinasList] = useState<AlokasiSKDinas[]>(() => getStoredAlokasiSKDinasList());
  const [drafts, setDrafts] = useState<Record<string, AlokasiSKDinas>>({});
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [monthlyRows, setMonthlyRows] = useState<SkMonthlyDraft[]>(() => getStoredMonthlySkRows());
  const [monthlyYear, setMonthlyYear] = useState(new Date().getFullYear());
  const [monthlyImporting, setMonthlyImporting] = useState(false);


  useEffect(() => {
    if (!selectedKabupaten && kabupatenList.length > 0) setSelectedKabupaten(kabupatenList[0]);
  }, [selectedKabupaten, kabupatenList]);

  useEffect(() => {
    // Draft totals are year-specific; do not carry unsaved values across years.
    setDrafts({});
    setDirty({});
  }, [monthlyYear]);

  useEffect(() => {
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<AlokasiSKDinas[]>).detail;
      setSkDinasList(Array.isArray(detail) ? detail : getStoredAlokasiSKDinasList());
    };
    const refreshMonthly = (event: Event) => {
      const detail = (event as CustomEvent<SkMonthlyDraft[]>).detail;
      if (Array.isArray(detail)) setMonthlyRows(detail);
    };
    window.addEventListener('sipupuk:sk-dinas-monthly-updated', refreshMonthly);
    window.addEventListener('sipupuk:sk-dinas-updated', refresh);
    return () => { window.removeEventListener('sipupuk:sk-dinas-updated', refresh); window.removeEventListener('sipupuk:sk-dinas-monthly-updated', refreshMonthly); };
  }, []);

  const kecamatanList = useMemo(
    () => registeredWilayah
      .filter((item) => item.namaKabupaten.trim().toLocaleLowerCase('id-ID') === selectedKabupaten.trim().toLocaleLowerCase('id-ID'))
      .map((item) => item.namaKecamatan)
      .filter(Boolean)
      .filter((name, index, list) => list.findIndex((value) => value.trim().toLocaleLowerCase('id-ID') === name.trim().toLocaleLowerCase('id-ID')) === index)
      .sort((a, b) => a.localeCompare(b, 'id')),
    [registeredWilayah, selectedKabupaten]
  );

  const getRow = (kecamatan: string) => {
    const key = rowKey(selectedKabupaten, kecamatan);
    const resolvedEntry = findAlokasiSKDinasForKecamatan(skDinasList, selectedKabupaten, kecamatan, monthlyYear);
    const hasMonthlySource = hasMonthlySkForKecamatan(selectedKabupaten, kecamatan, monthlyYear);
    if (hasMonthlySource && resolvedEntry) {
      return { ...(drafts[key] || {}), ...resolvedEntry, statusSK: drafts[key]?.statusSK ?? resolvedEntry.statusSK ?? '' };
    }
    return drafts[key] || resolvedEntry || emptyEntry(selectedKabupaten, kecamatan);
  };

  const updateRow = (kecamatan: string, patch: Partial<AlokasiSKDinas>) => {
    const key = rowKey(selectedKabupaten, kecamatan);
    setDrafts((previous) => ({
      ...previous,
      [key]: { ...getRow(kecamatan), ...patch, kabupaten: selectedKabupaten, kecamatan },
    }));
    setDirty((previous) => ({ ...previous, [key]: true }));
    setMessage('');
  };

  const saveRows = async (onlyKecamatan?: string) => {
    const targets = onlyKecamatan ? [onlyKecamatan] : kecamatanList.filter((name) => dirty[rowKey(selectedKabupaten, name)]);
    if (targets.length === 0) {
      setMessage('Tidak ada perubahan yang perlu disimpan.');
      return;
    }

    setSaving(true);
    try {
      let nextList = skDinasList;
      for (const kecamatan of targets) {
        const key = rowKey(selectedKabupaten, kecamatan);
        const entry = drafts[key] || getRow(kecamatan);
        nextList = upsertAlokasiSKDinasInList(nextList, {
          ...entry,
          kabupaten: selectedKabupaten,
          kecamatan,
          statusSK: String(entry.statusSK || ''),
          urea: Number(entry.urea) || 0,
          npk: Number(entry.npk) || 0,
          npkFormula: Number(entry.npkFormula) || 0,
          organik: Number(entry.organik) || 0,
          za: Number(entry.za) || 0,
          sp36: Number(entry.sp36) || 0,
          organikCair: Number(entry.organikCair) || 0,
        });
      }
      setSkDinasList(nextList);
      await saveSingleDatabaseToDB({ skDinas: nextList });
      
      incrementPendingMariaDbPush();
      setDirty((previous) => {
        const next = { ...previous };
        targets.forEach((name) => { delete next[rowKey(selectedKabupaten, name)]; });
        return next;
      });
      setMessage(`Berhasil menyimpan SK Dinas untuk ${targets.length} Kecamatan.`);
    } catch {
      setMessage('Penyimpanan ke database gagal. Periksa koneksi lalu coba kembali.');
    } finally {
      setSaving(false);
    }
  };


  const visibleMonthlyRows = monthlyRows.filter((row) =>
    row.tahun === monthlyYear &&
    cleanWilayahKey(row.kabupaten) === cleanWilayahKey(selectedKabupaten)
  );

  const persistMonthlyRows = async (nextRows: SkMonthlyDraft[]) => {
    // Persist the durable database snapshot first. Only publish the imported rows
    // to the UI/localStorage mirror after IndexedDB confirms the write.
    await saveSingleDatabaseToDB({ skDinas: skDinasList, skDinasMonthly: nextRows });
    saveStoredMonthlySkRows(nextRows);
    setMonthlyRows(nextRows);
    incrementPendingMariaDbPush();
  };

  const handleMonthlyImport = async (file?: File) => {
    if (!file) return;
    setMonthlyImporting(true);
    setMessage('');
    try {
      const parsed = await parseSkMonthlyWorkbook(file, selectedKabupaten, registeredWilayah);
      if (!parsed.length) throw new Error('Tidak ada baris alokasi yang dapat diimpor.');
      const merged = new Map(monthlyRows.map((row) => [monthlyRowId(row), row]));
      for (const row of parsed) merged.set(monthlyRowId(row), row);
      const next = Array.from(merged.values());
      await persistMonthlyRows(next);
      setMessage(`Berhasil mengimpor ${parsed.length.toLocaleString('id-ID')} baris alokasi SK Dinas bulanan (Kg).`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Gagal membaca file Excel.');
    } finally { setMonthlyImporting(false); }
  };

  const exportMonthlyTemplate = () => {
    const headers = ['KABUPATEN','ID DISTRIBUTOR','DISTRIBUTOR','KODE KEC','KECAMATAN','JENIS PUPUK',...SK_DINAS_MONTHS,'TOTAL'];
    const example = [selectedKabupaten,'ID001','Nama Distributor','331001','Nama Kecamatan','UREA',...SK_DINAS_MONTHS.map(() => 0),0];
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, utils.aoa_to_sheet([headers,example]), 'Alokasi SK Dinas');
    writeFile(workbook, 'Template_Alokasi_SK_Dinas_Bulanan.xlsx');
  };

  const dirtyCount = kecamatanList.filter((name) => dirty[rowKey(selectedKabupaten, name)]).length;

  return (
    <div className="sipupuk-module p-4 md:p-6 space-y-4 sipupuk-sk-dinas-module">
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-emerald-800">
            <ClipboardList className="w-5 h-5" />
            <h2 className="text-xl font-black text-slate-900">Input SK Dinas per Kecamatan</h2>
          </div>
          <p className="text-sm text-slate-500 mt-1">Kelola alokasi SK Dinas seluruh Kecamatan dalam satu Kabupaten pada satu halaman.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-bold text-slate-600">
            Kabupaten
            <select value={selectedKabupaten} onChange={(event) => setSelectedKabupaten(event.target.value)} className="mt-1 block min-w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
              {kabupatenList.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <button type="button" disabled={saving || dirtyCount === 0} onClick={() => void saveRows()} className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-40">
            <Save className="w-4 h-4" /> {saving ? 'Menyimpan...' : `Simpan Semua (${dirtyCount})`}
          </button>
        </div>
      </div>

      {message && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{message}</div>}

      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
          <div>
            <h3 className="font-black text-slate-900">Breakdown Alokasi SK Dinas per Distributor / Kecamatan / Bulan</h3>
            <p className="text-xs text-slate-500 mt-1">Seluruh nilai bulanan dalam kilogram. Kunci data: tahun, kabupaten, ID distributor, kode kecamatan, dan jenis pupuk.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-bold text-slate-600">Tahun
              <input type="number" value={monthlyYear} onChange={(e) => setMonthlyYear(Number(e.target.value) || new Date().getFullYear())} className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <button type="button" onClick={exportMonthlyTemplate} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">Unduh Template Excel</button>
            <label className={`cursor-pointer rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white ${monthlyImporting ? 'opacity-50 pointer-events-none' : ''}`}>
              {monthlyImporting ? 'Mengimpor...' : 'Import Excel'}
              <input type="file" accept=".xlsx,.xls" className="hidden" disabled={monthlyImporting} onChange={(e) => { void handleMonthlyImport(e.target.files?.[0]); e.currentTarget.value = ''; }} />
            </label>
          </div>
        </div>
        <div className="overflow-auto border border-slate-200 rounded-lg">
          <table className="min-w-[1850px] w-full text-[11px]">
            <thead className="bg-slate-800 text-white sticky top-0"><tr>
              {['KABUPATEN','ID DISTRIBUTOR','DISTRIBUTOR','KODE KEC','KECAMATAN','JENIS PUPUK',...SK_DINAS_MONTHS,'TOTAL'].map((h) => <th key={h} className="px-2 py-2 text-left whitespace-nowrap">{h}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {visibleMonthlyRows.map((row) => <tr key={row.id} className="hover:bg-slate-50">
                <td className="px-2 py-2">{row.kabupaten}</td><td className="px-2 py-2 font-mono">{row.idDistributor}</td><td className="px-2 py-2">{row.distributor}</td><td className="px-2 py-2 font-mono">{row.kodeKec}</td><td className="px-2 py-2">{row.kecamatan}</td><td className="px-2 py-2 font-bold">{row.jenisPupuk}</td>
                {SK_DINAS_MONTHS.map((month) => <td key={month} className="px-2 py-2 text-right tabular-nums">{Number(row.bulan[month] || 0).toLocaleString('id-ID')}</td>)}
                <td className="px-2 py-2 text-right font-black tabular-nums">{getSkRowTotal(row).toLocaleString('id-ID')}</td>
              </tr>)}
              {!visibleMonthlyRows.length && <tr><td colSpan={19} className="px-4 py-10 text-center text-slate-500">Belum ada data breakdown bulanan untuk tahun dan Kabupaten ini.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="text-right text-xs text-slate-500">{visibleMonthlyRows.length.toLocaleString('id-ID')} baris · {visibleMonthlyRows.reduce((sum,row) => sum + getSkRowTotal(row),0).toLocaleString('id-ID')} Kg total</div>
      </section>


      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1500px] text-xs text-left">
            <thead className="bg-slate-800 text-white">
              <tr>
                <th className="sticky left-0 z-20 bg-slate-800 px-3 py-3 min-w-44">Nama Kabupaten</th>
                <th className="sticky left-44 z-20 bg-slate-800 px-3 py-3 min-w-40">Nama Kecamatan</th>
                {FERTILIZERS.map((field) => <th key={field.key} className="px-2 py-3 min-w-32 text-right">{field.label}<span className="block font-normal text-slate-300">({field.unit})</span></th>)}
                <th className="px-3 py-3 min-w-56">Status SK</th>
                <th className="px-3 py-3 min-w-28 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {kecamatanList.map((kecamatan) => {
                const key = rowKey(selectedKabupaten, kecamatan);
                const row = getRow(kecamatan);
                const monthlyBacked = hasMonthlySkForKecamatan(selectedKabupaten, kecamatan, monthlyYear);
                const exists = Boolean(findAlokasiSKDinasForKecamatan(skDinasList, selectedKabupaten, kecamatan, monthlyYear));
                return (
                  <tr key={key} className={dirty[key] ? 'bg-amber-50/60' : 'hover:bg-slate-50'}>
                    <td className="sticky left-0 z-10 bg-inherit px-3 py-2 font-semibold text-slate-700">{selectedKabupaten}</td>
                    <td className="sticky left-44 z-10 bg-inherit px-3 py-2 font-semibold text-slate-800">{kecamatan}</td>
                    {FERTILIZERS.map((field) => (
                      <td key={field.key} className="px-2 py-2">
                        <input type="number" min="0" step="any" value={Number(row[field.key] || 0)} disabled={monthlyBacked} title={monthlyBacked ? 'Nilai dihitung otomatis dari breakdown SK Dinas bulanan.' : 'Nilai SK Dinas legacy; akan digantikan setelah breakdown bulanan diimpor.'} onChange={(event) => updateRow(kecamatan, { [field.key]: event.target.value === '' ? 0 : Number(event.target.value) })} className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-right tabular-nums focus:border-emerald-500 focus:outline-none ${monthlyBacked ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'}`} />
                      </td>
                    ))}
                    <td className="px-2 py-2">
                      <input type="text" value={row.statusSK || ''} onChange={(event) => updateRow(kecamatan, { statusSK: event.target.value })} placeholder="Isi status SK secara manual..." className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 focus:border-emerald-500 focus:outline-none" />
                    </td>
                    <td className="px-2 py-2 text-center">
                      <button type="button" disabled={saving || !dirty[key]} onClick={() => void saveRows(kecamatan)} className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1.5 font-bold text-white disabled:opacity-40">
                        <Check className="w-3.5 h-3.5" /> Simpan
                      </button>
                      {exists && <span className="mt-1 block text-[10px] text-emerald-700">Tersimpan</span>}
                    </td>
                  </tr>
                );
              })}
              {kecamatanList.length === 0 && <tr><td colSpan={11} className="px-4 py-12 text-center text-slate-500">Belum ada Kecamatan terdaftar pada Kabupaten ini.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <p className="text-[11px] text-slate-500">Jika tersedia breakdown bulanan untuk tahun terpilih, total SK per Kecamatan dan jenis pupuk dihitung otomatis dari penjumlahan seluruh distributor dan bulan. Kolom total menjadi hanya-baca agar seluruh modul menggunakan satu sumber SK Dinas. Kecamatan tanpa breakdown bulanan masih menampilkan data legacy sampai dilakukan import.</p>
    </div>
  );
};
