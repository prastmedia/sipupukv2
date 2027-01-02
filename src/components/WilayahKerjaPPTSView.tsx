import React, { useEffect, useMemo, useState } from 'react';
import { Search, Store, MapPin, Users, PackageCheck } from 'lucide-react';
import type { PetaniRecord } from '../types/fertilizer';
import type { KiosCoverageState, KiosCoverageScope } from '../utils/kiosCoverage';
import { makeCoverageScopeKey } from '../utils/kiosCoverage';
import { getResolvedNamaDesa } from '../utils/poktanUtils';
import { resolveKiosName } from '../utils/kiosUtils';
import {
  AlokasiSKDinas,
  findAlokasiSKDinasForKecamatan,
  getStoredAlokasiSKDinasList,
} from '../utils/skDinasStorage';

type Basis = 'erdkk' | 'sk_dinas';
type FertilizerKey = 'urea' | 'npk' | 'npkFormula' | 'organik' | 'za' | 'sp36' | 'organikCair';
type PivotRow = {
  key: string; kodeKios: string; namaKios: string; desa: string; kodeDesa: string;
  poktan: string; petani: Set<string>; records: number;
  urea: number; npk: number; npkFormula: number; organik: number; za: number; sp36: number; organikCair: number;
};
interface Props {
  records: PetaniRecord[];
  kabupaten: string;
  kecamatan: string;
  kiosCoverage: KiosCoverageState;
  skDinasList?: AlokasiSKDinas[];
}

const FIELDS: Array<{ key: FertilizerKey; label: string; record: keyof PetaniRecord; sk: keyof AlokasiSKDinas }> = [
  { key: 'urea', label: 'Urea', record: 'pupukUreaMT1', sk: 'urea' },
  { key: 'npk', label: 'NPK', record: 'pupukNpkMT1', sk: 'npk' },
  { key: 'npkFormula', label: 'NPK Formula', record: 'pupukNpkFormulaMT1', sk: 'npkFormula' },
  { key: 'organik', label: 'Organik', record: 'pupukOrganikMT1', sk: 'organik' },
  { key: 'za', label: 'ZA', record: 'pupukZaMT1', sk: 'za' },
  { key: 'sp36', label: 'SP36', record: 'pupukSp36MT1', sk: 'sp36' },
  { key: 'organikCair', label: 'Organik Cair', record: 'pupukOrganikCairMT1', sk: 'organikCair' },
];

const NUMBER_FIELDS: Record<FertilizerKey, [keyof PetaniRecord, keyof PetaniRecord, keyof PetaniRecord]> = {
  urea: ['pupukUreaMT1', 'pupukUreaMT2', 'pupukUreaMT3'],
  npk: ['pupukNpkMT1', 'pupukNpkMT2', 'pupukNpkMT3'],
  npkFormula: ['pupukNpkFormulaMT1', 'pupukNpkFormulaMT2', 'pupukNpkFormulaMT3'],
  organik: ['pupukOrganikMT1', 'pupukOrganikMT2', 'pupukOrganikMT3'],
  za: ['pupukZaMT1', 'pupukZaMT2', 'pupukZaMT3'],
  sp36: ['pupukSp36MT1', 'pupukSp36MT2', 'pupukSp36MT3'],
  organikCair: ['pupukOrganikCairMT1', 'pupukOrganikCairMT2', 'pupukOrganikCairMT3'],
};

const amount = (record: PetaniRecord, key: keyof PetaniRecord) => Number(record[key] || 0) || 0;
const fmt = (value: number) => value.toLocaleString('id-ID', { maximumFractionDigits: 2 });

export const WilayahKerjaPPTSView: React.FC<Props> = ({
  records, kabupaten, kecamatan, kiosCoverage, skDinasList = [],
}) => {
  const [basis, setBasis] = useState<Basis>('erdkk');
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 25;
  const [currentSkList, setCurrentSkList] = useState<AlokasiSKDinas[]>(skDinasList);

  useEffect(() => {
    setCurrentSkList(skDinasList);
  }, [skDinasList]);

  useEffect(() => {
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<AlokasiSKDinas[]>).detail;
      setCurrentSkList(Array.isArray(detail) ? detail : getStoredAlokasiSKDinasList());
    };
    window.addEventListener('sipupuk:sk-dinas-updated', refresh);
    return () => window.removeEventListener('sipupuk:sk-dinas-updated', refresh);
  }, []);

  useEffect(() => { setCurrentPage(1); }, [search, basis]);

  const scopedRecords = useMemo(() => records.filter(row =>
    String(row.kabupaten || '').trim().toLocaleLowerCase('id-ID') === kabupaten.trim().toLocaleLowerCase('id-ID') &&
    String(row.kecamatan || '').trim().toLocaleLowerCase('id-ID') === kecamatan.trim().toLocaleLowerCase('id-ID')
  ), [records, kabupaten, kecamatan]);

  const sk = useMemo(
    () => findAlokasiSKDinasForKecamatan(currentSkList, kabupaten, kecamatan),
    [currentSkList, kabupaten, kecamatan]
  );

  const denominators = useMemo(() => {
    const totals = {} as Record<FertilizerKey, number>;
    for (const field of FIELDS) {
      totals[field.key] = scopedRecords.reduce((sum, row) =>
        sum + NUMBER_FIELDS[field.key].reduce((seasonSum, name) => seasonSum + amount(row, name), 0), 0);
    }
    return totals;
  }, [scopedRecords]);

  const assignmentByScope = useMemo(() => {
    const map = new Map<string, KiosCoverageState['assignments'][number]>();
    (kiosCoverage.assignments || []).forEach(item => map.set(item.scopeKey, item));
    return map;
  }, [kiosCoverage.assignments]);

  const pivot = useMemo(() => {
    const map = new Map<string, PivotRow>();
    for (const record of scopedRecords) {
      const desaResolved = getResolvedNamaDesa(record.kodeDesa, record.kabupaten, record.kecamatan);
      const desa = desaResolved && desaResolved !== '-' ? desaResolved : (record.kodeDesa || 'Tanpa Desa');
      const scope: KiosCoverageScope = {
        kabupaten: record.kabupaten || kabupaten,
        kecamatan: record.kecamatan || kecamatan,
        kodeDesa: record.kodeDesa || '',
        desa,
        poktan: record.namaPoktan || 'Tanpa Poktan',
      };
      const assignment = assignmentByScope.get(makeCoverageScopeKey(scope));
      const kodeKios = assignment?.kodeKios || record.kodeKios || '';
      const namaKios = assignment?.namaKios || record.namaKios || '';
      const resolvedKios = resolveKiosName(kodeKios, namaKios);
      const kiosKey = (kodeKios || resolvedKios).trim().toLocaleLowerCase('id-ID');
      const key = [kiosKey, record.kodeDesa || desa, scope.poktan].join('|').toLocaleLowerCase('id-ID');
      let row = map.get(key);
      if (!row) {
        row = {
          key, kodeKios, namaKios: resolvedKios, desa, kodeDesa: record.kodeDesa || '',
          poktan: scope.poktan, petani: new Set<string>(), records: 0,
          urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0,
        };
        map.set(key, row);
      }
      row.records += 1;
      if (record.ktp) row.petani.add(String(record.ktp));
      for (const field of FIELDS) {
        const erdkkAmount = NUMBER_FIELDS[field.key].reduce((sum, name) => sum + amount(record, name), 0);
        const skAmount = denominators[field.key] > 0
          ? erdkkAmount * (Number(sk?.[field.sk] || 0) / denominators[field.key])
          : 0;
        row[field.key] += basis === 'erdkk' ? erdkkAmount : skAmount;
      }
    }
    return [...map.values()].sort((a, b) =>
      a.namaKios.localeCompare(b.namaKios, 'id') ||
      a.desa.localeCompare(b.desa, 'id') ||
      a.poktan.localeCompare(b.poktan, 'id')
    );
  }, [scopedRecords, assignmentByScope, denominators, sk, basis, kabupaten, kecamatan]);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('id-ID');
    return q ? pivot.filter(row =>
      [row.kodeKios, row.namaKios, row.desa, row.kodeDesa, row.poktan].some(value =>
        String(value || '').toLocaleLowerCase('id-ID').includes(q)
      )
    ) : pivot;
  }, [pivot, search]);

  const totals = useMemo(() => filtered.reduce((sum, row) => {
    for (const field of FIELDS) sum[field.key] += row[field.key];
    sum.petani += row.petani.size;
    return sum;
  }, { urea: 0, npk: 0, npkFormula: 0, organik: 0, za: 0, sp36: 0, organikCair: 0, petani: 0 }), [filtered]);
  const uniqueFarmerCount = useMemo(() => {
    const uniqueNiks = new Set<string>();
    for (const row of filtered) {
      for (const nik of row.petani) uniqueNiks.add(nik);
    }
    return uniqueNiks.size;
  }, [filtered]);
  const uniquePoktanCount = useMemo(
    () => new Set(filtered.map(row => [row.kodeDesa || row.desa, row.poktan].join('|'))).size,
    [filtered]
  );
  const uniqueKiosCount = useMemo(
    () => new Set(filtered.map(row => row.kodeKios || row.namaKios)).size,
    [filtered]
  );
  const uniqueDesaCount = useMemo(
    () => new Set(filtered.map(row => row.kodeDesa || row.desa)).size,
    [filtered]
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => { if (currentPage > totalPages) setCurrentPage(totalPages); }, [currentPage, totalPages]);
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, currentPage, pageSize]);
  const exportRows = useMemo(() => [
    ['PPTS / Kios', 'Kode Kios', 'Desa', 'Kode Desa', 'Kelompok Tani', 'Petani (NIK)', 'Urea', 'NPK', 'NPK Formula', 'Organik', 'ZA', 'SP36', 'Organik Cair'],
    ...filtered.map(row => [
      row.namaKios, row.kodeKios, row.desa, row.kodeDesa, row.poktan,
      row.petani.size, fmt(row.urea), fmt(row.npk), fmt(row.npkFormula),
      fmt(row.organik), fmt(row.za), fmt(row.sp36), fmt(row.organikCair),
    ]),
  ], [filtered]);
  const exportRowsJson = useMemo(() => JSON.stringify(exportRows), [exportRows]);

  return (
    <div className="sipupuk-module space-y-5 sipupuk-ppts-module">
      <div className="flex flex-col gap-1">
        <h3 className="text-lg font-black text-slate-900 flex items-center gap-2"><Store className="w-5 h-5 text-emerald-700" /> Wilayah Kerja PPTS</h3>
        <p className="text-sm text-slate-500">Pivot cakupan PPTS/Kios menurut Desa dan Poktan di Kecamatan {kecamatan}.</p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">PPTS / Kios</div><div className="text-xl font-black">{uniqueKiosCount.toLocaleString('id-ID')}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Desa tercakup</div><div className="text-xl font-black">{uniqueDesaCount.toLocaleString('id-ID')}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Poktan tercakup</div><div className="text-xl font-black">{uniquePoktanCount.toLocaleString('id-ID')}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-3"><div className="text-xs text-slate-500">Petani (NIK unik)</div><div className="text-xl font-black">{uniqueFarmerCount.toLocaleString('id-ID')}</div></div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h4 className="font-bold text-slate-800">Pivot Cakupan Kios & Alokasi Pupuk</h4>
            <p className="text-xs text-slate-500">Kabupaten {kabupaten} · Kecamatan {kecamatan} · Satuan Kg, Organik Cair mengikuti satuan sumber.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setBasis('erdkk')} className={`rounded-lg px-3 py-2 text-xs font-bold border ${basis === 'erdkk' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-600 border-slate-300'}`}>e-RDKK</button>
            <button type="button" onClick={() => setBasis('sk_dinas')} className={`rounded-lg px-3 py-2 text-xs font-bold border ${basis === 'sk_dinas' ? 'bg-emerald-700 text-white border-emerald-700' : 'bg-white text-slate-600 border-slate-300'}`}>SK Dinas</button>
          </div>
        </div>
        {basis === 'sk_dinas' && !sk && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">Alokasi SK Dinas untuk kecamatan ini belum tersedia. Nilai ditampilkan 0 sampai SK Dinas diinput.</div>}
        {basis === 'sk_dinas' && sk && <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs text-blue-800">Distribusi SK Dinas menggunakan rasio per jenis pupuk terhadap total e-RDKK kecamatan, mengikuti dasar perhitungan rekapitulasi SK Dinas.</div>}
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Cari nama/kode kios, desa, atau poktan..." className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm" />
        </div>
        <div className="overflow-x-auto">
          <table data-export-title="Wilayah Kerja PPTS" data-export-filter={`Kabupaten: ${kabupaten} | Kecamatan: ${kecamatan} | Basis: ${basis === "erdkk" ? "e-RDKK" : "SK Dinas"} | Pencarian: ${search || "Semua"}`} data-export-rows={exportRowsJson} className="w-full min-w-[1250px] text-sm text-left">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-3 py-3">PPTS / Kios</th><th className="px-3 py-3">Desa</th><th className="px-3 py-3">Poktan</th>
                <th className="px-3 py-3 text-right">Petani</th><th className="px-3 py-3 text-right">Urea</th><th className="px-3 py-3 text-right">NPK</th>
                <th className="px-3 py-3 text-right">NPK Formula</th><th className="px-3 py-3 text-right">Organik</th><th className="px-3 py-3 text-right">ZA</th>
                <th className="px-3 py-3 text-right">SP36</th><th className="px-3 py-3 text-right">Organik Cair</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedRows.map(row => <tr key={row.key} className="hover:bg-slate-50">
                <td className="px-3 py-2 font-semibold text-slate-800"><div>{row.namaKios}</div><div className="text-[10px] font-mono text-slate-400">{row.kodeKios || 'Kode tidak tersedia'}</div></td>
                <td className="px-3 py-2">{row.desa}<div className="text-[10px] text-slate-400">{row.kodeDesa}</div></td>
                <td className="px-3 py-2">{row.poktan}</td><td className="px-3 py-2 text-right tabular-nums">{row.petani.size.toLocaleString('id-ID')}</td>
                {FIELDS.map(field => <td key={field.key} className="px-3 py-2 text-right tabular-nums">{fmt(row[field.key])}</td>)}
              </tr>)}
              {filtered.length === 0 && <tr><td colSpan={11} className="px-4 py-10 text-center text-slate-500">Belum ada data cakupan PPTS/Kios pada kecamatan ini.</td></tr>}
            </tbody>
            {filtered.length > 0 && <tfoot className="bg-slate-100 font-black text-slate-800">
              <tr><td className="px-3 py-3" colSpan={3}>TOTAL TAMPILAN</td><td className="px-3 py-3 text-right">{totals.petani.toLocaleString('id-ID')}</td>{FIELDS.map(field => <td key={field.key} className="px-3 py-3 text-right">{fmt(totals[field.key])}</td>)}</tr>
            </tfoot>}
          </table>
        </div>
        {filtered.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-t border-slate-100 pt-3">
            <span className="text-xs text-slate-500">
              Menampilkan {((currentPage - 1) * pageSize + 1).toLocaleString('id-ID')}–{Math.min(currentPage * pageSize, filtered.length).toLocaleString('id-ID')} dari {filtered.length.toLocaleString('id-ID')} baris. Seluruh data tetap dihitung pada ringkasan.
            </span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={currentPage <= 1} onClick={() => setCurrentPage(page => Math.max(1, page - 1))} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40">Sebelumnya</button>
              <span className="text-xs font-bold text-slate-600">Halaman {currentPage} / {totalPages}</span>
              <button type="button" disabled={currentPage >= totalPages} onClick={() => setCurrentPage(page => Math.min(totalPages, page + 1))} className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 disabled:opacity-40">Berikutnya</button>
            </div>
          </div>
        )}
        <p className="text-[11px] text-slate-500 flex items-start gap-2"><PackageCheck className="w-4 h-4 shrink-0" /> Angka e-RDKK menjumlahkan alokasi MT1 + MT2 + MT3. Angka SK Dinas dibagi proporsional per jenis pupuk menggunakan rasio SK Dinas terhadap total e-RDKK di kecamatan; sumber e-RDKK tidak diubah.</p>
      </section>
    </div>
  );
};
