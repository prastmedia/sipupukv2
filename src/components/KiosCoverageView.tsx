import React, { useMemo, useState } from 'react';
import type { PetaniRecord } from '../types/fertilizer';
import {
  KiosCoverageState,
  manuallyMoveKiosCoverage,
} from '../utils/kiosCoverage';

interface Props {
  state: KiosCoverageState;
  records: PetaniRecord[];
  onChange: (next: KiosCoverageState) => void;
}

export const KiosCoverageView: React.FC<Props> = ({ state, records, onChange }) => {
  const [selectedKios, setSelectedKios] = useState<Record<string, string>>({});
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const farmerCounts = useMemo(() => {
    const counts = new Map<string, number>();
    records.forEach(record => {
      const key = [
        record.kabupaten, record.kecamatan, record.kodeDesa, record.namaPoktan,
      ].map(value => String(value || '').trim().toLocaleUpperCase('id-ID')).join('::');
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return counts;
  }, [records]);

  const addKiosk = () => {
    const kodeKios = newCode.trim();
    const namaKios = newName.trim();
    if (!kodeKios && !namaKios) return;
    const key = (kodeKios || namaKios).toLocaleUpperCase('id-ID');
    if (state.officialKiosks.some(item =>
      (item.kodeKios || item.namaKios).toLocaleUpperCase('id-ID') === key
    )) return;
    onChange({
      ...state,
      officialKiosks: [...state.officialKiosks, { kodeKios, namaKios }],
    });
    setNewCode('');
    setNewName('');
  };

  const grouped = useMemo(() => {
    const map = new Map<string, typeof state.assignments>();
    state.assignments.forEach(item => {
      const key = item.kecamatan || 'Kecamatan belum ditentukan';
      map.set(key, [...(map.get(key) || []), item]);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'id'));
  }, [state.assignments]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-black text-slate-800">Manajemen Cakupan Kios</h2>
        <p className="text-sm text-slate-500">Pengelolaan cakupan per Kecamatan, Kios, Desa, dan Poktan. Perubahan hanya tersimpan lokal sampai Super Admin melakukan Manual Push.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Kios resmi</div><div className="text-2xl font-black text-slate-800">{state.officialKiosks.length.toLocaleString('id-ID')}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Cakupan aktif</div><div className="text-2xl font-black text-slate-800">{state.assignments.length.toLocaleString('id-ID')}</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Riwayat migrasi</div><div className="text-2xl font-black text-slate-800">{state.migrations.length.toLocaleString('id-ID')}</div></div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <h3 className="font-bold text-slate-800">Tambah kios resmi</h3>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr_auto] gap-2">
          <input value={newCode} onChange={event => setNewCode(event.target.value)} placeholder="Kode kios (RT00000xxxxx)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input value={newName} onChange={event => setNewName(event.target.value)} placeholder="Nama kios resmi" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <button type="button" onClick={addKiosk} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white">Tambah kios</button>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3 font-bold text-slate-800">Cakupan aktif</div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-4 py-3">Kecamatan</th><th className="px-4 py-3">Kios aktif</th><th className="px-4 py-3">Desa</th><th className="px-4 py-3">Kelompok tani</th><th className="px-4 py-3">Petani</th><th className="px-4 py-3">Ubah cakupan</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {grouped.flatMap(([kecamatan, assignments]) => assignments.map(item => {
                const countKey = [item.kabupaten, item.kecamatan, item.kodeDesa, item.poktan].map(value => String(value || '').trim().toLocaleUpperCase('id-ID')).join('::');
                const currentChoice = selectedKios[item.scopeKey] || '';
                return <tr key={item.scopeKey}>
                  <td className="px-4 py-3"><div className="font-semibold">{kecamatan}</div><div className="text-xs text-slate-400">{item.kabupaten}</div></td>
                  <td className="px-4 py-3"><div className="font-semibold">{item.namaKios}</div><div className="text-xs text-slate-400">{item.kodeKios}</div></td>
                  <td className="px-4 py-3">{item.desa || item.kodeDesa || '-'}</td>
                  <td className="px-4 py-3">{item.poktan}</td>
                  <td className="px-4 py-3 tabular-nums">{(farmerCounts.get(countKey) || 0).toLocaleString('id-ID')}</td>
                  <td className="px-4 py-3">
                    <div className="flex gap-2">
                      <select value={currentChoice} onChange={event => setSelectedKios(prev => ({ ...prev, [item.scopeKey]: event.target.value }))} className="max-w-[190px] rounded-lg border border-slate-300 px-2 py-1.5 text-xs">
                        <option value="">Pilih kios tujuan</option>
                        {state.officialKiosks.map((kiosk, index) => <option key={index} value={String(index)}>{kiosk.namaKios || kiosk.kodeKios}</option>)}
                      </select>
                      <button type="button" disabled={currentChoice === ''} onClick={() => {
                        const destination = state.officialKiosks[Number(currentChoice)];
                        if (destination) onChange(manuallyMoveKiosCoverage(state, item.scopeKey, destination));
                        setSelectedKios(prev => ({ ...prev, [item.scopeKey]: '' }));
                      }} className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Pindahkan</button>
                    </div>
                  </td>
                </tr>;
              }))}
              {state.assignments.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">Belum ada cakupan kios yang dapat dipastikan dari e-RDKK.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="border-b border-slate-200 px-4 py-3 font-bold text-slate-800">Riwayat perpindahan cakupan</div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Waktu</th><th className="px-4 py-3">Poktan / Desa</th><th className="px-4 py-3">Kios asal</th><th className="px-4 py-3">Kios tujuan</th><th className="px-4 py-3">Pemicu</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {[...state.migrations].reverse().map(item => <tr key={item.id}>
                <td className="px-4 py-3 whitespace-nowrap">{new Date(item.migratedAt).toLocaleString('id-ID')}</td>
                <td className="px-4 py-3">{item.scope.poktan}<div className="text-xs text-slate-400">{item.scope.desa || item.scope.kodeDesa}</div></td>
                <td className="px-4 py-3">{item.sourceNamaKios || item.sourceKodeKios || 'Belum dipetakan'}</td>
                <td className="px-4 py-3">{item.destinationNamaKios || item.destinationKodeKios}</td>
                <td className="px-4 py-3">{item.transactionType === 'manual' ? 'Perubahan manual' : item.transactionType.toUpperCase() + ' · ' + item.transactionStatus}</td>
              </tr>)}
              {state.migrations.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">Belum ada riwayat perpindahan.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {(state.newFarmers || []).length > 0 && <section className="rounded-xl border border-blue-200 bg-blue-50 p-4 space-y-2">
        <h3 className="font-bold text-blue-900">Petani Baru – Belum Terdaftar e-RDKK ({state.newFarmers.length})</h3>
        <p className="text-xs text-blue-800">Data transaksi ditampilkan terpisah. Alokasi e-RDKK berstatus belum diketahui, bukan nol, sampai NIK ditemukan pada impor e-RDKK berikutnya.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead className="text-xs uppercase text-blue-800"><tr><th className="py-2 pr-3">NIK</th><th className="py-2 pr-3">Nama petani</th><th className="py-2 pr-3">Kecamatan / Desa</th><th className="py-2 pr-3">Poktan</th><th className="py-2">Kios</th></tr></thead>
            <tbody className="divide-y divide-blue-100">{state.newFarmers.map(item => <tr key={item.scopeKey}>
              <td className="py-2 pr-3 font-mono">{item.nik}</td><td className="py-2 pr-3">{item.namaPetani}</td>
              <td className="py-2 pr-3">{item.kecamatan} / {item.desa || item.kodeDesa}</td><td className="py-2 pr-3">{item.poktan}</td>
              <td className="py-2">{item.namaKios}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>}

      {state.unmappedTransactions.length > 0 && <section className="rounded-xl border border-amber-200 bg-amber-50 p-4">
        <h3 className="font-bold text-amber-900">Transaksi belum terpetakan ({state.unmappedTransactions.length})</h3>
        <ul className="mt-2 space-y-1 text-sm text-amber-800">{state.unmappedTransactions.map(item => <li key={item.transactionId}>{item.transactionId} · NIK {item.nik || '-'} · {item.reason}</li>)}</ul>
      </section>}
    </div>
  );
};
