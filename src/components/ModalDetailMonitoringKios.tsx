import React, { useState } from 'react';
import {
  X,
  Layers,
  Store,
  CreditCard,
  QrCode,
  Calendar,
  Users,
} from 'lucide-react';
import { PetaniRecord } from '../types/fertilizer';
import { formatKg, formatHa } from '../utils/analytics';
import { resolveKiosName } from '../utils/kiosUtils';
import { resolvePoktanName } from '../utils/poktanUtils';
import { getMusimTanamFromDate, getBulanFromDate } from '../utils/transaksiStorage';
import {
  FarmerMonitoringRow,
  FertilizerBreakdown,
} from '../utils/monitoringCalculations';

interface ModalDetailMonitoringKiosProps {
  farmer: FarmerMonitoringRow;
  initialKiosKey?: string;
  records: PetaniRecord[];
  onClose: () => void;
}

export const ModalDetailMonitoringKios: React.FC<ModalDetailMonitoringKiosProps> = ({
  farmer,
  initialKiosKey,
  records,
  onClose,
}) => {
  // Always select a specific (NIK + Nama Pengecer) Kios identity — never mix/accumulate across different Kios!
  const defaultKey =
    initialKiosKey && initialKiosKey !== 'ALL'
      ? initialKiosKey
      : farmer.rowKey || farmer.kiosKey || farmer.kiosBreakdowns[0]?.rowKey || '';

  const [activeKiosKey, setActiveKiosKey] = useState<string>(defaultKey);

  const selectedKiosObj =
    farmer.kiosBreakdowns.find((k) => k.rowKey === activeKiosKey || k.kiosKey === activeKiosKey) ||
    farmer.kiosBreakdowns[0] ||
    null;

  const activeKiosBreakdown = selectedKiosObj || farmer;

  const activeNamaKios = selectedKiosObj ? selectedKiosObj.namaKios : farmer.namaKios;
  const activeKodeKios = selectedKiosObj ? selectedKiosObj.kodeKios : farmer.kodeKios;
  const activePoktan =
    selectedKiosObj && selectedKiosObj.poktanList.length > 0
      ? selectedKiosObj.poktanList.join(', ')
      : farmer.namaPoktan;
  const activeDesa =
    selectedKiosObj && selectedKiosObj.desaList.length > 0
      ? selectedKiosObj.desaList.join(', ')
      : farmer.desa;

  const alokasiMT1: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.alokasiMT1
    : farmer.alokasiMT1;
  const alokasiMT2: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.alokasiMT2
    : farmer.alokasiMT2;
  const alokasiMT3: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.alokasiMT3
    : farmer.alokasiMT3;
  const alokasiTahunan: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.alokasiTahunan
    : farmer.alokasiTahunan;

  const ktMT1: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.ktMT1 : farmer.ktMT1;
  const ktMT2: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.ktMT2 : farmer.ktMT2;
  const ktMT3: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.ktMT3 : farmer.ktMT3;
  const ktTahunan: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.ktTahunan
    : farmer.ktTahunan;

  const ipMT1: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.ipMT1 : farmer.ipMT1;
  const ipMT2: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.ipMT2 : farmer.ipMT2;
  const ipMT3: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.ipMT3 : farmer.ipMT3;
  const ipTahunan: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.ipTahunan
    : farmer.ipTahunan;

  const tebusMT1: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.tebusMT1
    : farmer.tebusMT1;
  const tebusMT2: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.tebusMT2
    : farmer.tebusMT2;
  const tebusMT3: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.tebusMT3
    : farmer.tebusMT3;
  const tebusTahunan: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.tebusTahunan
    : farmer.tebusTahunan;

  const sisaMT1: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.sisaMT1 : farmer.sisaMT1;
  const sisaMT2: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.sisaMT2 : farmer.sisaMT2;
  const sisaMT3: FertilizerBreakdown = selectedKiosObj ? selectedKiosObj.sisaMT3 : farmer.sisaMT3;
  const sisaTahunan: FertilizerBreakdown = selectedKiosObj
    ? selectedKiosObj.sisaTahunan
    : farmer.sisaTahunan;

  const statusMT1 = selectedKiosObj ? selectedKiosObj.statusMT1 : farmer.statusMT1;
  const statusMT2 = selectedKiosObj ? selectedKiosObj.statusMT2 : farmer.statusMT2;
  const statusMT3 = selectedKiosObj ? selectedKiosObj.statusMT3 : farmer.statusMT3;
  const statusTahunan = selectedKiosObj ? selectedKiosObj.statusTahunan : farmer.statusTahunan;

  const monthlyBreakdowns = selectedKiosObj
    ? selectedKiosObj.monthlyBreakdowns
    : farmer.monthlyBreakdowns;

  const ktTransactions = selectedKiosObj
    ? selectedKiosObj.ktTransactions
    : farmer.ktTransactions;
  const ipTransactions = selectedKiosObj
    ? selectedKiosObj.ipTransactions
    : farmer.ipTransactions;
  const isRedeemedViaSibling = selectedKiosObj
    ? selectedKiosObj.isRedeemedViaSiblingPoktan
    : farmer.isRedeemedViaSiblingPoktan;
  const siblingRedeemedName = selectedKiosObj
    ? selectedKiosObj.siblingPoktanRedeemedNames?.[0]
    : farmer.siblingPoktanRedeemedNames?.[0];

  const renderFertilizerCells = (b: FertilizerBreakdown, boldClass = '') => (
    <>
      <td className={`p-2 text-right font-mono ${boldClass}`}>{formatKg(b.urea)}</td>
      <td className={`p-2 text-right font-mono ${boldClass}`}>{formatKg(b.npk)}</td>
      <td className={`p-2 text-right font-mono ${boldClass}`}>{formatKg(b.za)}</td>
      <td className={`p-2 text-right font-mono ${boldClass}`}>{formatKg(b.sp36)}</td>
      <td className={`p-2 text-right font-mono ${boldClass}`}>{formatKg(b.organik)}</td>
      <td className={`p-2 text-right font-mono ${boldClass}`}>{formatKg(b.organikCair)}</td>
      <td className={`p-2 text-right font-mono ${boldClass}`}>{formatKg(b.npkFormula)}</td>
      <td className={`p-2 text-right font-mono font-black ${boldClass}`}>{formatKg(b.total)}</td>
    </>
  );

  const renderSisaCells = (s: FertilizerBreakdown) => (
    <>
      <td className={`p-2 text-right font-mono ${s.urea < 0 ? 'text-rose-600 font-black' : ''}`}>
        {formatKg(s.urea)}
      </td>
      <td className={`p-2 text-right font-mono ${s.npk < 0 ? 'text-rose-600 font-black' : ''}`}>
        {formatKg(s.npk)}
      </td>
      <td className={`p-2 text-right font-mono ${s.za < 0 ? 'text-rose-600 font-black' : ''}`}>
        {formatKg(s.za)}
      </td>
      <td className={`p-2 text-right font-mono ${s.sp36 < 0 ? 'text-rose-600 font-black' : ''}`}>
        {formatKg(s.sp36)}
      </td>
      <td className={`p-2 text-right font-mono ${s.organik < 0 ? 'text-rose-600 font-black' : ''}`}>
        {formatKg(s.organik)}
      </td>
      <td
        className={`p-2 text-right font-mono ${s.organikCair < 0 ? 'text-rose-600 font-black' : ''}`}
      >
        {formatKg(s.organikCair)}
      </td>
      <td
        className={`p-2 text-right font-mono ${s.npkFormula < 0 ? 'text-rose-600 font-black' : ''}`}
      >
        {formatKg(s.npkFormula)}
      </td>
      <td
        className={`p-2 text-right font-mono font-black ${
          s.total < 0 ? 'text-rose-600' : 'text-emerald-800'
        }`}
      >
        {formatKg(s.total)}
      </td>
    </>
  );

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-6xl w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-5 max-h-[92vh] overflow-y-auto">
        {/* Modal Header */}
        <div className="flex items-start justify-between border-b border-slate-100 pb-4 gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-100 text-emerald-800">
                Kartu Kendali Identitas (NIK/KTP + Nama Pengecer + Kode Kios Pengecer)
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-purple-100 text-purple-900 border border-purple-300">
                Pengecer Aktif: {activeNamaKios} (Kode: {activeKodeKios})
              </span>
              {farmer.isMultiKios && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-purple-700 text-white">
                  Terdeteksi di {farmer.kiosBreakdowns.length} Kios Pengecer (Dipisah Per Nama &amp; Kode Kios)
                </span>
              )}
              {(statusMT1 === 'MELEBIHI' ||
                statusMT2 === 'MELEBIHI' ||
                statusMT3 === 'MELEBIHI' ||
                statusTahunan === 'MELEBIHI') && (
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-600 text-white">
                  Status di Kios Ini: Melebihi Alokasi
                </span>
              )}
            </div>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900">
              NIK: <span className="font-mono text-emerald-800">{farmer.ktp}</span> &mdash;{' '}
              <span className="text-purple-800">{activeNamaKios}</span>{' '}
              <span className="font-mono text-sm text-purple-700">(Kode Kios: {activeKodeKios})</span>
            </h3>
            <p className="text-xs text-slate-600">
              Nama Petani (Display): <strong className="text-slate-900">{farmer.namaPetani}</strong>{' '}
              &bull; Kec: <strong className="text-slate-900">{farmer.kecamatan}</strong> &bull;
              Poktan:{' '}
              <strong className="text-emerald-800">
                {activeKiosBreakdown.poktanList && activeKiosBreakdown.poktanList.length > 1
                  ? activeKiosBreakdown.poktanList.join(' • ')
                  : resolvePoktanName(farmer.ktp, farmer.namaPetani, activePoktan, records)}
              </strong>{' '}
              &bull; Desa: <strong className="text-slate-800">{activeDesa}</strong>
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ============================================================ */}
        {/* Daftar Terpisah Per Kios Pengecer untuk NIK Ini (Tidak Digabung) */}
        {/* ============================================================ */}
        <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 flex items-center gap-2">
                <Store className="w-4 h-4 text-purple-600" />
                <span>
                  Pemantauan Transaksi Petani Per Kios Pengecer (1 Kios dalam 1 Kecamatan)
                </span>
              </h4>
              <p className="text-[11px] text-slate-500">
                Perhitungan alokasi, transaksi tebus, dan sisa kuota murni dipisahkan per kios per NIK/KTP (tanpa akumulasi lintas kios).
                Anda dapat memilih tab masing-masing kios di bawah ini untuk melihat riwayat transaksi petani di kios mana saja secara detail.
              </p>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-purple-100 text-purple-900 shrink-0 self-start sm:self-auto">
              {farmer.kiosBreakdowns.length} Identitas Kios Pengecer untuk NIK {farmer.ktp}
            </span>
          </div>

          {/* Kios Selector Tabs (Each tab is a separate NIK + Nama Pengecer identity) */}
          <div className="flex flex-wrap items-center gap-2">
            {farmer.kiosBreakdowns.map((kb, idx) => {
              const itemKey = kb.rowKey || `${kb.kiosKey}-${idx}`;
              const isSelected = selectedKiosObj ? selectedKiosObj.rowKey === kb.rowKey || activeKiosKey === kb.rowKey || activeKiosKey === kb.kiosKey : activeKiosKey === kb.kiosKey;
              const isOverKios =
                kb.statusMT1 === 'MELEBIHI' ||
                kb.statusMT2 === 'MELEBIHI' ||
                kb.statusMT3 === 'MELEBIHI' ||
                kb.statusTahunan === 'MELEBIHI';
              return (
                <button
                  key={itemKey}
                  type="button"
                  onClick={() => setActiveKiosKey(kb.rowKey || kb.kiosKey)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-2 border ${
                    isSelected
                      ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                      : isOverKios
                      ? 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100'
                      : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>
                    Kios #{idx + 1}: {kb.namaKios}
                  </span>
                  {kb.kodeKios !== '-' && (
                    <span className="font-mono text-[10px] opacity-80">({kb.kodeKios})</span>
                  )}
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Tebus {formatKg(kb.tebusTahunan.total)} / Alok{' '}
                    {formatKg(kb.alokasiTahunan.total)} Kg
                  </span>
                </button>
              );
            })}
          </div>

          {/* Per-Kios Separate Identity Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-slate-100 text-slate-700 font-extrabold uppercase border-b border-slate-200">
                <tr>
                  <th className="p-2.5">No</th>
                  <th className="p-2.5">Identitas (NIK + Nama Pengecer)</th>
                  <th className="p-2.5">Status e-RDKK di Kios</th>
                  <th className="p-2.5">Poktan &amp; Desa</th>
                  <th className="p-2.5 text-right">Alokasi MT1 / MT2 / MT3</th>
                  <th className="p-2.5 text-right text-emerald-800">Alokasi Kios 1 Thn</th>
                  <th className="p-2.5 text-right text-blue-700">Tebus KT Kios</th>
                  <th className="p-2.5 text-right text-teal-700">Tebus i-Pubers Kios</th>
                  <th className="p-2.5 text-right font-black">Total Tebus Kios</th>
                  <th className="p-2.5 text-right">Sisa Kuota Kios</th>
                  <th className="p-2.5 text-center">Status Kios</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {farmer.kiosBreakdowns.map((kb, idx) => {
                  const itemKey = kb.rowKey || `${kb.kiosKey}-${idx}`;
                  const isSelected = selectedKiosObj ? selectedKiosObj.rowKey === kb.rowKey || activeKiosKey === kb.rowKey || activeKiosKey === kb.kiosKey : activeKiosKey === kb.kiosKey;
                  const isOver =
                    kb.statusMT1 === 'MELEBIHI' ||
                    kb.statusMT2 === 'MELEBIHI' ||
                    kb.statusMT3 === 'MELEBIHI' ||
                    kb.statusTahunan === 'MELEBIHI';
                  return (
                    <tr
                      key={itemKey}
                      onClick={() => setActiveKiosKey(kb.rowKey || kb.kiosKey)}
                      className={`cursor-pointer transition ${
                        isSelected ? 'bg-purple-50/90 font-semibold' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="p-2.5 font-mono text-slate-500">{idx + 1}</td>
                      <td className="p-2.5">
                        <div className="font-bold text-slate-900">{kb.namaKios}</div>
                        <div className="text-[10px] font-mono text-purple-700">
                          NIK: {kb.ktp} &bull; Kode: {kb.kodeKios}
                        </div>
                      </td>
                      <td className="p-2.5">
                        {kb.isRegisteredInErdkk ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            Terdaftar e-RDKK ({kb.erdkkRecordCount} baris)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900">
                            Transaksi Kios Lain (Non e-RDKK)
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">
                        <div className="font-semibold text-slate-800">
                          {kb.poktanList.join(', ') || farmer.namaPoktan}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Desa: {kb.desaList.join(', ') || farmer.desa} &bull; Lahan:{' '}
                          {formatHa(Math.max(kb.luasLahanMT1, kb.luasLahanMT2, kb.luasLahanMT3))} Ha
                        </div>
                      </td>
                      <td className="p-2.5 text-right font-mono text-[10px] text-slate-600">
                        MT1: {formatKg(kb.alokasiMT1.total)} | MT2: {formatKg(kb.alokasiMT2.total)}{' '}
                        | MT3: {formatKg(kb.alokasiMT3.total)}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-emerald-900">
                        {formatKg(kb.alokasiTahunan.total)} Kg
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-blue-700">
                        {formatKg(kb.ktTahunan.total)} Kg ({kb.ktTransactions.length}x)
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-teal-700">
                        {formatKg(kb.ipTahunan.total)} Kg ({kb.ipTransactions.length}x)
                      </td>
                      <td className="p-2.5 text-right font-mono font-black text-slate-900">
                        {formatKg(kb.tebusTahunan.total)} Kg
                      </td>
                      <td
                        className={`p-2.5 text-right font-mono font-bold ${
                          kb.sisaTahunan.total < 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatKg(kb.sisaTahunan.total)} Kg
                      </td>
                      <td className="p-2.5 text-center">
                        {isOver ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white">
                            MELEBIHI
                          </span>
                        ) : kb.tebusTahunan.total > 0 ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                            SESUAI
                          </span>
                        ) : kb.isRedeemedViaSiblingPoktan ? (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-teal-800 border border-teal-300"
                            title={`Telah melakukan penebusan melalui Poktan ${kb.siblingPoktanRedeemedNames?.[0] || 'Lain'} di PPTS ini`}
                          >
                            Sudah Tebus (Poktan Lain)
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 text-slate-500">
                            Belum Tebus
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* ============================================================ */}
        {/* Rincian Alokasi Per Kelompok Tani di PPTS Ini (Jika Multi-Poktan) */}
        {/* ============================================================ */}
        {activeKiosBreakdown.poktanDetails && activeKiosBreakdown.poktanDetails.length > 1 && (
          <div className="bg-cyan-50/70 rounded-2xl p-4 border border-cyan-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-cyan-950 flex items-center gap-2">
                  <Users className="w-4 h-4 text-cyan-700" />
                  <span>
                    Rincian Alokasi Petani Per Kelompok Tani di PPTS {activeNamaKios} ({activeKiosBreakdown.poktanDetails.length} Poktan Diakumulasi)
                  </span>
                </h4>
                <p className="text-[11px] text-cyan-800">
                  Petani ini terdaftar di {activeKiosBreakdown.poktanDetails.length} Kelompok Tani pada PPTS yang sama. Sesuai ketentuan,
                  seluruh alokasinya diakumulasikan menjadi 1 total kuota pada PPTS ini sehingga transaksi tebus tidak terbaca melebihi alokasi
                  selama kuota dari kelompok tani lainnya di PPTS ini masih tersedia.
                </p>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-cyan-200/80 text-cyan-900 shrink-0 self-start sm:self-auto border border-cyan-300">
                Akumulasi: {formatKg(alokasiTahunan.total)} Kg (Total Gabungan)
              </span>
            </div>

            <div className="overflow-x-auto rounded-xl border border-cyan-200 bg-white">
              <table className="w-full text-[11px] text-left border-collapse">
                <thead className="bg-cyan-100/70 text-cyan-950 font-extrabold uppercase border-b border-cyan-200">
                  <tr>
                    <th className="p-2.5">No</th>
                    <th className="p-2.5">Nama Kelompok Tani</th>
                    <th className="p-2.5">Desa</th>
                    <th className="p-2.5">Komoditas</th>
                    <th className="p-2.5 text-right">Luas Lahan (Ha)</th>
                    <th className="p-2.5 text-right">Alokasi MT1</th>
                    <th className="p-2.5 text-right">Alokasi MT2</th>
                    <th className="p-2.5 text-right">Alokasi MT3</th>
                    <th className="p-2.5 text-right bg-cyan-100 font-black text-cyan-950">Alokasi 1 Tahun</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeKiosBreakdown.poktanDetails.map((pd, pIdx) => (
                    <tr key={pIdx} className="hover:bg-cyan-50/30 transition">
                      <td className="p-2.5 font-mono text-slate-400">{pIdx + 1}</td>
                      <td className="p-2.5 font-bold text-slate-900">{pd.namaPoktan}</td>
                      <td className="p-2.5 text-slate-600">{pd.desa}</td>
                      <td className="p-2.5 text-slate-600">{pd.komoditasList.join(', ') || '-'}</td>
                      <td className="p-2.5 text-right font-mono">
                        {pd.luasLahanMT1 > 0 ? `${pd.luasLahanMT1.toFixed(2)} Ha` : '-'}
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-blue-700">
                        {formatKg(pd.alokasiMT1.total)} Kg
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-emerald-700">
                        {formatKg(pd.alokasiMT2.total)} Kg
                      </td>
                      <td className="p-2.5 text-right font-mono font-semibold text-amber-700">
                        {formatKg(pd.alokasiMT3.total)} Kg
                      </td>
                      <td className="p-2.5 text-right font-mono font-black text-emerald-950 bg-cyan-50/50">
                        {formatKg(pd.alokasiTahunan.total)} Kg
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-cyan-100/50 font-black text-cyan-950 border-t-2 border-cyan-200">
                    <td colSpan={5} className="p-2.5 text-right uppercase">
                      Total Alokasi Diakumulasi di PPTS Ini:
                    </td>
                    <td className="p-2.5 text-right font-mono text-blue-900">
                      {formatKg(alokasiMT1.total)} Kg
                    </td>
                    <td className="p-2.5 text-right font-mono text-emerald-900">
                      {formatKg(alokasiMT2.total)} Kg
                    </td>
                    <td className="p-2.5 text-right font-mono text-amber-900">
                      {formatKg(alokasiMT3.total)} Kg
                    </td>
                    <td className="p-2.5 text-right font-mono text-emerald-950 bg-cyan-200/50">
                      {formatKg(alokasiTahunan.total)} Kg
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* Matrix Comparison Table: Per Periode Musim Tanam (MT1/MT2/MT3) */}
        {/* ============================================================ */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-600" />
              <span>
                1. Perhitungan Alokasi vs Transaksi Per Periode Musim Tanam (MT1, MT2, MT3 &amp; 1
                Tahun)
              </span>
            </h4>
            <span className="text-xs font-bold text-purple-800 bg-purple-50 px-3 py-1 rounded-xl border border-purple-200">
              Identitas Aktif: NIK {farmer.ktp} + {activeNamaKios} (Kode: {activeKodeKios})
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-slate-800 text-white font-bold uppercase">
                <tr>
                  <th className="p-2.5">Periode Musim Tanam / Rincian</th>
                  <th className="p-2.5 text-right text-blue-300">Urea (Kg)</th>
                  <th className="p-2.5 text-right text-emerald-300">NPK (Kg)</th>
                  <th className="p-2.5 text-right text-indigo-300">ZA (Kg)</th>
                  <th className="p-2.5 text-right text-cyan-300">SP36 (Kg)</th>
                  <th className="p-2.5 text-right text-amber-300">Organik (Kg)</th>
                  <th className="p-2.5 text-right text-lime-300">Org. Cair (L)</th>
                  <th className="p-2.5 text-right text-purple-300">NPK Formula Khusus</th>
                  <th className="p-2.5 text-right bg-slate-900 text-yellow-300 font-black">
                    Total Pupuk
                  </th>
                  <th className="p-2.5 text-center">Status di Kios Ini</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {/* MT1 */}
                <tr className="bg-emerald-50">
                  <td colSpan={10} className="p-2 text-xs font-extrabold text-emerald-950">
                    Musim Tanam 1 (MT1 — Akumulasi Periode Bulan Januari, Februari, Maret, April)
                  </td>
                </tr>
                <tr>
                  <td className="p-2 pl-4 font-semibold text-slate-700">
                    &bull; Alokasi e-RDKK MT1 (NIK + {activeNamaKios})
                  </td>
                  {renderFertilizerCells(alokasiMT1)}
                  <td rowSpan={5} className="p-2 text-center align-middle border-l border-slate-200">
                    {statusMT1 === 'MELEBIHI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                        MELEBIHI ALOKASI
                      </span>
                    ) : statusMT1 === 'SESUAI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 block">
                        {tebusMT1.total === 0 && isRedeemedViaSibling
                          ? `Sudah Tebus (${siblingRedeemedName || 'Poktan Lain'})`
                          : 'SESUAI'}
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">
                        Belum Tebus
                      </span>
                    )}
                  </td>
                </tr>
                <tr className="text-blue-700 bg-blue-50/20">
                  <td className="p-2 pl-4">&bull; Tebus Kartu Tani (MT1: Jan–Apr)</td>
                  {renderFertilizerCells(ktMT1)}
                </tr>
                <tr className="text-teal-700 bg-teal-50/20">
                  <td className="p-2 pl-4">&bull; Tebus i-Pubers (MT1: Jan–Apr)</td>
                  {renderFertilizerCells(ipMT1)}
                </tr>
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td className="p-2 pl-4">&bull; Total Realisasi Tebus MT1 (KT + i-Pubers)</td>
                  {renderFertilizerCells(tebusMT1, 'font-bold')}
                </tr>
                <tr className="bg-slate-100/80 font-semibold">
                  <td className="p-2 pl-4 font-bold text-slate-800">&bull; Sisa Kuota MT1</td>
                  {renderSisaCells(sisaMT1)}
                </tr>

                {/* MT2 */}
                <tr className="bg-teal-50">
                  <td colSpan={10} className="p-2 text-xs font-extrabold text-teal-950">
                    Musim Tanam 2 (MT2 — Akumulasi Periode Bulan Mei, Juni, Juli, Agustus)
                  </td>
                </tr>
                <tr>
                  <td className="p-2 pl-4 font-semibold text-slate-700">
                    &bull; Alokasi e-RDKK MT2 (NIK + {activeNamaKios})
                  </td>
                  {renderFertilizerCells(alokasiMT2)}
                  <td rowSpan={5} className="p-2 text-center align-middle border-l border-slate-200">
                    {statusMT2 === 'MELEBIHI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                        MELEBIHI ALOKASI
                      </span>
                    ) : statusMT2 === 'SESUAI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 block">
                        {tebusMT2.total === 0 && isRedeemedViaSibling
                          ? `Sudah Tebus (${siblingRedeemedName || 'Poktan Lain'})`
                          : 'SESUAI'}
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">
                        Belum Tebus
                      </span>
                    )}
                  </td>
                </tr>
                <tr className="text-blue-700 bg-blue-50/20">
                  <td className="p-2 pl-4">&bull; Tebus Kartu Tani (MT2: Mei–Agt)</td>
                  {renderFertilizerCells(ktMT2)}
                </tr>
                <tr className="text-teal-700 bg-teal-50/20">
                  <td className="p-2 pl-4">&bull; Tebus i-Pubers (MT2: Mei–Agt)</td>
                  {renderFertilizerCells(ipMT2)}
                </tr>
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td className="p-2 pl-4">&bull; Total Realisasi Tebus MT2 (KT + i-Pubers)</td>
                  {renderFertilizerCells(tebusMT2, 'font-bold')}
                </tr>
                <tr className="bg-slate-100/80 font-semibold">
                  <td className="p-2 pl-4 font-bold text-slate-800">&bull; Sisa Kuota MT2</td>
                  {renderSisaCells(sisaMT2)}
                </tr>

                {/* MT3 */}
                <tr className="bg-amber-50">
                  <td colSpan={10} className="p-2 text-xs font-extrabold text-amber-950">
                    Musim Tanam 3 (MT3 — Akumulasi Periode Bulan September, Oktober, November,
                    Desember)
                  </td>
                </tr>
                <tr>
                  <td className="p-2 pl-4 font-semibold text-slate-700">
                    &bull; Alokasi e-RDKK MT3 (NIK + {activeNamaKios})
                  </td>
                  {renderFertilizerCells(alokasiMT3)}
                  <td rowSpan={5} className="p-2 text-center align-middle border-l border-slate-200">
                    {statusMT3 === 'MELEBIHI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                        MELEBIHI ALOKASI
                      </span>
                    ) : statusMT3 === 'SESUAI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 block">
                        {tebusMT3.total === 0 && isRedeemedViaSibling
                          ? `Sudah Tebus (${siblingRedeemedName || 'Poktan Lain'})`
                          : 'SESUAI'}
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">
                        Belum Tebus
                      </span>
                    )}
                  </td>
                </tr>
                <tr className="text-blue-700 bg-blue-50/20">
                  <td className="p-2 pl-4">&bull; Tebus Kartu Tani (MT3: Sep–Des)</td>
                  {renderFertilizerCells(ktMT3)}
                </tr>
                <tr className="text-teal-700 bg-teal-50/20">
                  <td className="p-2 pl-4">&bull; Tebus i-Pubers (MT3: Sep–Des)</td>
                  {renderFertilizerCells(ipMT3)}
                </tr>
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td className="p-2 pl-4">&bull; Total Realisasi Tebus MT3 (KT + i-Pubers)</td>
                  {renderFertilizerCells(tebusMT3, 'font-bold')}
                </tr>
                <tr className="bg-slate-100/80 font-semibold">
                  <td className="p-2 pl-4 font-bold text-slate-800">&bull; Sisa Kuota MT3</td>
                  {renderSisaCells(sisaMT3)}
                </tr>
              </tbody>

              {/* Kumulatif 1 Tahun di Kios Ini */}
              <tfoot className="bg-slate-800 text-white font-bold border-t-2 border-slate-700">
                <tr>
                  <td className="p-2.5 uppercase font-black">
                    TOTAL 1 TAHUN DI KIOS INI — ALOKASI e-RDKK (MT1+MT2+MT3)
                  </td>
                  {renderFertilizerCells(alokasiTahunan, 'text-emerald-300')}
                  <td
                    rowSpan={5}
                    className="p-2.5 text-center align-middle bg-slate-900 border-l border-slate-700"
                  >
                    {statusTahunan === 'MELEBIHI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-black bg-rose-600 text-white block">
                        OVER KUOTA
                      </span>
                    ) : statusTahunan === 'SESUAI' ? (
                      <span className="px-2 py-1 rounded text-[10px] font-bold bg-emerald-500 text-white block">
                        {tebusTahunan.total === 0 && isRedeemedViaSibling
                          ? `Sudah Tebus (${siblingRedeemedName || 'Poktan Lain'})`
                          : 'SESUAI ALOKASI'}
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded text-[10px] text-slate-400 block">
                        Belum Tebus
                      </span>
                    )}
                  </td>
                </tr>
                <tr className="bg-slate-800/95 text-blue-300">
                  <td className="p-2 uppercase font-bold pl-4">
                    &bull; Total 1 Tahun Tebus Kartu Tani (di {activeNamaKios})
                  </td>
                  {renderFertilizerCells(ktTahunan)}
                </tr>
                <tr className="bg-slate-800/95 text-teal-300">
                  <td className="p-2 uppercase font-bold pl-4">
                    &bull; Total 1 Tahun Tebus i-Pubers (di {activeNamaKios})
                  </td>
                  {renderFertilizerCells(ipTahunan)}
                </tr>
                <tr className="bg-slate-900 text-yellow-300">
                  <td className="p-2.5 uppercase font-black">
                    TOTAL REALISASI TEBUS 1 TAHUN DI KIOS INI (KT + i-PUBERS)
                  </td>
                  {renderFertilizerCells(tebusTahunan, 'text-yellow-300 font-black')}
                </tr>
                <tr className="bg-slate-950 text-white">
                  <td className="p-2.5 uppercase font-black">SISA KUOTA 1 TAHUN DI KIOS INI</td>
                  <td
                    className={`p-2.5 text-right font-mono ${
                      sisaTahunan.urea < 0 ? 'text-rose-400 font-black' : ''
                    }`}
                  >
                    {formatKg(sisaTahunan.urea)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-mono ${
                      sisaTahunan.npk < 0 ? 'text-rose-400 font-black' : ''
                    }`}
                  >
                    {formatKg(sisaTahunan.npk)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-mono ${
                      sisaTahunan.za < 0 ? 'text-rose-400 font-black' : ''
                    }`}
                  >
                    {formatKg(sisaTahunan.za)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-mono ${
                      sisaTahunan.sp36 < 0 ? 'text-rose-400 font-black' : ''
                    }`}
                  >
                    {formatKg(sisaTahunan.sp36)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-mono ${
                      sisaTahunan.organik < 0 ? 'text-rose-400 font-black' : ''
                    }`}
                  >
                    {formatKg(sisaTahunan.organik)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-mono ${
                      sisaTahunan.organikCair < 0 ? 'text-rose-400 font-black' : ''
                    }`}
                  >
                    {formatKg(sisaTahunan.organikCair)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-mono ${
                      sisaTahunan.npkFormula < 0 ? 'text-rose-400 font-black' : ''
                    }`}
                  >
                    {formatKg(sisaTahunan.npkFormula)}
                  </td>
                  <td
                    className={`p-2.5 text-right font-mono font-black ${
                      sisaTahunan.total < 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {formatKg(sisaTahunan.total)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 2. Rincian Transaksi Per Periode Bulan (Januari s/d Desember) */}
        {/* ============================================================ */}
        <div className="space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h4 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-purple-600" />
              <span>
                2. Pengelompokan Transaksi Petani Per Periode Bulan (Januari – Desember) &amp; Musim
                Tanam
              </span>
            </h4>
            <span className="text-[11px] font-semibold text-slate-600">
              Acuan: NIK <strong>{farmer.ktp}</strong> &bull; Pengecer{' '}
              <strong>{activeNamaKios}</strong> &bull; Kode Kios <strong>{activeKodeKios}</strong>
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-[11px] text-left border-collapse">
              <thead className="bg-slate-800 text-white font-bold uppercase">
                <tr>
                  <th className="p-2">Bulan</th>
                  <th className="p-2 text-center">Periode MT</th>
                  <th className="p-2 text-right text-blue-300">Tebus KT</th>
                  <th className="p-2 text-right text-teal-300">Tebus i-Pubers</th>
                  <th className="p-2 text-right">Urea</th>
                  <th className="p-2 text-right">NPK</th>
                  <th className="p-2 text-right">ZA</th>
                  <th className="p-2 text-right">SP36</th>
                  <th className="p-2 text-right">Organik</th>
                  <th className="p-2 text-right">Org. Cair</th>
                  <th className="p-2 text-right">NPK Formula</th>
                  <th className="p-2 text-right bg-slate-900 text-yellow-300 font-black">
                    Total Bulan
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthlyBreakdowns.map((mb) => {
                  const hasTx = mb.tebus.total > 0 || mb.ktTxCount > 0 || mb.ipTxCount > 0;
                  return (
                    <tr
                      key={mb.bulan}
                      className={
                        hasTx
                          ? 'bg-emerald-50/40 font-semibold text-slate-900'
                          : 'text-slate-400 hover:bg-slate-50'
                      }
                    >
                      <td className="p-2 font-bold">{mb.bulan}</td>
                      <td className="p-2 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                            mb.musimTanam === 'MT1'
                              ? 'bg-emerald-100 text-emerald-800'
                              : mb.musimTanam === 'MT2'
                              ? 'bg-teal-100 text-teal-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {mb.musimTanam}
                        </span>
                      </td>
                      <td className="p-2 text-right font-mono text-blue-700">
                        {formatKg(mb.kt.total)} Kg ({mb.ktTxCount}x)
                      </td>
                      <td className="p-2 text-right font-mono text-teal-700">
                        {formatKg(mb.ip.total)} Kg ({mb.ipTxCount}x)
                      </td>
                      <td className="p-2 text-right font-mono">{formatKg(mb.tebus.urea)}</td>
                      <td className="p-2 text-right font-mono">{formatKg(mb.tebus.npk)}</td>
                      <td className="p-2 text-right font-mono">{formatKg(mb.tebus.za)}</td>
                      <td className="p-2 text-right font-mono">{formatKg(mb.tebus.sp36)}</td>
                      <td className="p-2 text-right font-mono">{formatKg(mb.tebus.organik)}</td>
                      <td className="p-2 text-right font-mono">{formatKg(mb.tebus.organikCair)}</td>
                      <td className="p-2 text-right font-mono">{formatKg(mb.tebus.npkFormula)}</td>
                      <td className="p-2 text-right font-mono font-black bg-slate-50">
                        {formatKg(mb.tebus.total)} Kg
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* ============================================================ */}
        {/* 3. Riwayat Transaksi Kartu Tani & i-Pubers (Per Kios Ini)    */}
        {/* ============================================================ */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          {/* Kartu Tani Transactions */}
          <div className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-blue-600" />
                <span>Riwayat Transaksi Kartu Tani ({activeNamaKios})</span>
              </h5>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800">
                {ktTransactions.length} Transaksi
              </span>
            </div>

            {ktTransactions.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-400">
                Belum ada riwayat transaksi Kartu Tani pada kios pengecer ini.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {ktTransactions.map((tx, i) => {
                  const mt = getMusimTanamFromDate(tx.tglTebus, tx.bulan);
                  const bln = tx.bulan || getBulanFromDate(tx.tglTebus);
                  return (
                    <div
                      key={tx.id || i}
                      className="p-3 bg-white border border-slate-200 rounded-xl text-xs space-y-1.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-blue-600" />
                          <span>
                            {tx.tglTebus} ({bln})
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-[10px] font-black">
                          Periode {mt}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Pengecer / PPTS:{' '}
                        <span className="font-bold text-slate-900">
                          {resolveKiosName(tx.kodeKios, tx.namaKios)}
                        </span>{' '}
                        {tx.kodeKios && tx.kodeKios !== '-' && (
                          <span className="text-purple-700 font-mono text-[10px]">
                            ({tx.kodeKios})
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono text-slate-800 flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                        {tx.urea > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 font-bold">
                            Urea: {formatKg(tx.urea)} Kg
                          </span>
                        )}
                        {tx.npk > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold">
                            NPK: {formatKg(tx.npk)} Kg
                          </span>
                        )}
                        {tx.za > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold">
                            ZA: {formatKg(tx.za)} Kg
                          </span>
                        )}
                        {tx.sp36 > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-800 font-bold">
                            SP36: {formatKg(tx.sp36)} Kg
                          </span>
                        )}
                        {tx.organik > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">
                            Organik: {formatKg(tx.organik)} Kg
                          </span>
                        )}
                        {tx.organikCair > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-lime-50 text-lime-800 font-bold">
                            Org. Cair: {formatKg(tx.organikCair)} L
                          </span>
                        )}
                        {tx.npkFormula > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 font-bold">
                            NPK Formula: {formatKg(tx.npkFormula)} Kg
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* i-Pubers Transactions */}
          <div className="border border-slate-200 rounded-2xl p-4 space-y-3 bg-slate-50/50">
            <div className="flex items-center justify-between">
              <h5 className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-teal-600" />
                <span>Riwayat Transaksi i-Pubers ({activeNamaKios})</span>
              </h5>
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800">
                {ipTransactions.length} Transaksi
              </span>
            </div>

            {ipTransactions.length === 0 ? (
              <div className="text-center py-6 text-xs text-slate-400">
                Belum ada riwayat transaksi i-Pubers pada kios pengecer ini.
              </div>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {ipTransactions.map((tx, i) => {
                  const mt = getMusimTanamFromDate(tx.tglTebus, tx.bulan);
                  const bln = tx.bulan || getBulanFromDate(tx.tglTebus);
                  return (
                    <div
                      key={tx.id || i}
                      className="p-3 bg-white border border-slate-200 rounded-xl text-xs space-y-1.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between font-bold text-slate-800">
                        <span className="flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-teal-600" />
                          <span>
                            {tx.tglTebus} ({bln}) &bull; {tx.noTransaksi}
                          </span>
                        </span>
                        <span className="px-2 py-0.5 rounded bg-teal-50 text-teal-800 text-[10px] font-black">
                          Periode {mt}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600">
                        Pengecer / PPTS:{' '}
                        <span className="font-bold text-slate-900">
                          {resolveKiosName(tx.kodeKios, tx.namaKios)}
                        </span>{' '}
                        {tx.kodeKios && tx.kodeKios !== '-' && (
                          <span className="text-purple-700 font-mono text-[10px]">
                            ({tx.kodeKios})
                          </span>
                        )}{' '}
                        &bull; Komoditas: <span className="font-semibold">{tx.komoditas || '-'}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-800 flex flex-wrap gap-1.5 pt-1 border-t border-slate-100">
                        {tx.urea > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 font-bold">
                            Urea: {formatKg(tx.urea)} Kg
                          </span>
                        )}
                        {tx.npk > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold">
                            NPK: {formatKg(tx.npk)} Kg
                          </span>
                        )}
                        {tx.za > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold">
                            ZA: {formatKg(tx.za)} Kg
                          </span>
                        )}
                        {tx.sp36 > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-800 font-bold">
                            SP36: {formatKg(tx.sp36)} Kg
                          </span>
                        )}
                        {tx.organik > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold">
                            Organik: {formatKg(tx.organik)} Kg
                          </span>
                        )}
                        {tx.organikCair > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-lime-50 text-lime-800 font-bold">
                            Org. Cair: {formatKg(tx.organikCair)} L
                          </span>
                        )}
                        {tx.npkFormula > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 font-bold">
                            NPK Formula: {formatKg(tx.npkFormula)} Kg
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex justify-end pt-2 border-t border-slate-100">
          <button
            onClick={onClose}
            className="px-5 py-2.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-xl transition cursor-pointer"
          >
            Tutup Kartu Kendali
          </button>
        </div>
      </div>
    </div>
  );
};
