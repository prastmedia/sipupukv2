import React, { useEffect, useMemo, useState } from 'react';
import { Building2, Database, Info } from 'lucide-react';
import type { PetaniRecord } from '../types/fertilizer';
import type { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import { formatKg } from '../utils/analytics';
import {
  buildMonthlyDashboard,
  getStoredMonthlySkRows,
  getTransactionFertilizerAmount,
  isRealizedF6Transaction,
  monthKeyFromTransaction,
  SK_DINAS_FERTILIZERS,
  type AlokasiSKDinasBulanan,
  type SkFertilizer,
} from '../utils/skDinasMonthly';
import { cleanWilayahKey } from '../utils/skDinasStorage';
import { isSameKabupaten } from '../utils/wilayahUtils';

interface DashboardRekapKecamatanProps {
  records: PetaniRecord[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  kabupaten: string;
  year: number;
}

interface FertilizerTotals {
  erdkk: number;
  sk: number;
  kartuTani: number;
  ipubers: number;
}

interface DistributorSummary {
  key: string;
  distributor: string;
  idDistributor: string;
  kecamatan: string;
  fertilizers: Record<SkFertilizer, FertilizerTotals>;
}

const emptyFertilizerTotals = (): Record<SkFertilizer, FertilizerTotals> =>
  Object.fromEntries(SK_DINAS_FERTILIZERS.map((fertilizer) => [
    fertilizer,
    { erdkk: 0, sk: 0, kartuTani: 0, ipubers: 0 },
  ])) as Record<SkFertilizer, FertilizerTotals>;

const transactionTotalsByDistrictMonth = (
  transactions: Array<TransaksiKartuTani | TransaksiIpubers>,
  source: 'kartu_tani' | 'ipubers',
  kabupaten: string
): Map<string, number> => {
  const totals = new Map<string, number>();
  for (const transaction of transactions) {
    if (!isSameKabupaten(transaction.kabupaten, kabupaten)) continue;
    if (!isRealizedF6Transaction(transaction, source)) continue;
    const month = monthKeyFromTransaction(transaction);
    if (!month) continue;
    const district = cleanWilayahKey(transaction.kecamatan);
    for (const fertilizer of SK_DINAS_FERTILIZERS) {
      const amount = getTransactionFertilizerAmount(transaction, fertilizer);
      if (amount <= 0) continue;
      const key = [district, fertilizer, month].join('|');
      totals.set(key, (totals.get(key) || 0) + amount);
    }
  }
  return totals;
};

export const DashboardRekapKecamatan: React.FC<DashboardRekapKecamatanProps> = ({
  records,
  kartuTaniRecords,
  ipubersRecords,
  kabupaten,
  year,
}) => {
  const [monthlySkRows, setMonthlySkRows] = useState<AlokasiSKDinasBulanan[]>(() => getStoredMonthlySkRows());

  useEffect(() => {
    const refresh = (event?: Event) => {
      const detail = (event as CustomEvent<AlokasiSKDinasBulanan[]> | undefined)?.detail;
      setMonthlySkRows(Array.isArray(detail) ? detail : getStoredMonthlySkRows());
    };
    window.addEventListener('sipupuk:sk-dinas-monthly-updated', refresh);
    return () => window.removeEventListener('sipupuk:sk-dinas-monthly-updated', refresh);
  }, []);

  const monthlyRows = useMemo(() => buildMonthlyDashboard({
    kabupaten,
    year,
    skRows: monthlySkRows,
    records: records as unknown as Array<Record<string, unknown> & {
      kabupaten?: string; kecamatan?: string; kodeKios?: string; namaKios?: string;
    }>,
    kartuTani: kartuTaniRecords,
    ipubers: ipubersRecords,
  }), [kabupaten, year, monthlySkRows, records, kartuTaniRecords, ipubersRecords]);

  const summaries = useMemo(() => {
    const ktTotals = transactionTotalsByDistrictMonth(kartuTaniRecords, 'kartu_tani', kabupaten);
    const ipTotals = transactionTotalsByDistrictMonth(ipubersRecords, 'ipubers', kabupaten);
    const districtSkTotals = new Map<string, number>();

    for (const item of monthlyRows) {
      const key = [cleanWilayahKey(item.kecamatan), item.jenisPupuk, item.bulan].join('|');
      districtSkTotals.set(key, (districtSkTotals.get(key) || 0) + item.alokasiSK);
    }

    const grouped = new Map<string, DistributorSummary>();
    for (const item of monthlyRows) {
      const district = cleanWilayahKey(item.kecamatan);
      const monthKey = [district, item.jenisPupuk, item.bulan].join('|');
      const districtSk = districtSkTotals.get(monthKey) || 0;
      const share = districtSk > 0 ? item.alokasiSK / districtSk : 0;
      const key = [item.idDistributor || item.distributor, district].join('|');
      const current = grouped.get(key) || {
        key,
        distributor: item.distributor || 'Distributor belum tercatat',
        idDistributor: item.idDistributor || '',
        kecamatan: item.kecamatan,
        fertilizers: emptyFertilizerTotals(),
      };
      const fertilizer = current.fertilizers[item.jenisPupuk];
      fertilizer.erdkk += item.alokasiErdkk;
      fertilizer.sk += item.alokasiSK;
      fertilizer.kartuTani += (ktTotals.get(monthKey) || 0) * share;
      fertilizer.ipubers += (ipTotals.get(monthKey) || 0) * share;
      grouped.set(key, current);
    }

    return Array.from(grouped.values()).sort((a, b) =>
      a.kecamatan.localeCompare(b.kecamatan, 'id') ||
      a.distributor.localeCompare(b.distributor, 'id')
    );
  }, [monthlyRows, kartuTaniRecords, ipubersRecords, kabupaten]);

  const totals = useMemo(() => {
    const result = emptyFertilizerTotals();
    for (const row of summaries) {
      for (const fertilizer of SK_DINAS_FERTILIZERS) {
        const cell = row.fertilizers[fertilizer];
        result[fertilizer].erdkk += cell.erdkk;
        result[fertilizer].sk += cell.sk;
        result[fertilizer].kartuTani += cell.kartuTani;
        result[fertilizer].ipubers += cell.ipubers;
      }
    }
    return result;
  }, [summaries]);

  const formatPercent = (realized: number, allocation: number) =>
    allocation > 0 ? `${((realized / allocation) * 100).toFixed(1)}%` : '—';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="flex flex-col gap-2 border-b border-slate-200 bg-slate-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-sm font-black text-slate-900">
            <Building2 className="h-4 w-4 text-sky-700" />
            Rekap Alokasi dan Realisasi per Kecamatan
          </h2>
          <p className="mt-0.5 text-[11px] text-slate-500">
            {kabupaten} · Tahun database {year} · {summaries.length.toLocaleString('id-ID')} baris distributor/kecamatan
          </p>
        </div>
        <div className="flex items-center gap-1.5 self-start rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[10px] font-bold text-sky-800 sm:self-auto">
          <Database className="h-3.5 w-3.5" />
          Satuan Kg (Organik Cair mengikuti satuan sumber)
        </div>
      </div>

      <div className="flex items-start gap-2 border-b border-sky-100 bg-sky-50/60 px-4 py-2 text-[11px] leading-relaxed text-slate-600">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-700" />
        <span>
          Alokasi e-RDKK per distributor mengikuti proporsi alokasi SK bulanan pada kecamatan yang sama.
          Realisasi hanya menghitung transaksi berstatus berhasil/tersalurkan sesuai aturan sumber transaksi.
          Sisa dihitung dari alokasi dikurangi realisasi; nilai negatif tetap ditampilkan jika realisasi melampaui alokasi.
        </span>
      </div>

      {summaries.length === 0 ? (
        <div className="px-4 py-10 text-center">
          <Database className="mx-auto mb-2 h-7 w-7 text-slate-300" />
          <p className="text-xs font-bold text-slate-600">Belum ada data alokasi SK bulanan untuk {kabupaten} tahun {year}.</p>
          <p className="mt-1 text-[11px] text-slate-500">Isi atau sinkronkan SK Dinas bulanan agar rekap distributor dapat ditampilkan.</p>
        </div>
      ) : (
        <div className="max-h-[72vh] overflow-auto">
          <table className="min-w-[1900px] w-full border-collapse text-[10px] tabular-nums">
            <thead className="sticky top-0 z-20">
              <tr className="bg-slate-800 text-white">
                <th rowSpan={2} className="sticky left-0 z-30 min-w-[180px] border border-slate-600 bg-slate-800 px-2 py-2 text-left">Nama Distributor</th>
                <th rowSpan={2} className="sticky left-[180px] z-30 min-w-[125px] border border-slate-600 bg-slate-800 px-2 py-2 text-left">Kecamatan</th>
                {SK_DINAS_FERTILIZERS.map((fertilizer) => (
                  <th key={fertilizer} colSpan={7} className="border border-slate-600 bg-slate-800 px-2 py-2 text-center">{fertilizer}</th>
                ))}
              </tr>
              <tr className="bg-slate-100 text-slate-700">
                {SK_DINAS_FERTILIZERS.map((fertilizer) => (
                  <React.Fragment key={fertilizer}>
                    {['e-RDKK', 'SK Dinas', 'Kartu Tani', 'i-Pubers', 'Sisa SK', 'Sisa e-RDKK', '% Realisasi'].map((label) => (
                      <th key={label} className="min-w-[82px] border border-slate-300 px-2 py-1.5 text-right">{label}</th>
                    ))}
                  </React.Fragment>
                ))}
              </tr>
            </thead>
            <tbody>
              {summaries.map((row) => (
                <tr key={row.key} className="odd:bg-white even:bg-slate-50/80 hover:bg-sky-50">
                  <td className="sticky left-0 z-10 border border-slate-200 bg-inherit px-2 py-2 font-bold text-slate-800">{row.distributor}</td>
                  <td className="sticky left-[180px] z-10 border border-slate-200 bg-inherit px-2 py-2 text-slate-700">{row.kecamatan}</td>
                  {SK_DINAS_FERTILIZERS.map((fertilizer) => {
                    const cell = row.fertilizers[fertilizer];
                    const realized = cell.kartuTani + cell.ipubers;
                    const sisaSk = cell.sk - realized;
                    const sisaErdkk = cell.erdkk - realized;
                    return (
                      <React.Fragment key={fertilizer}>
                        <td className="border border-slate-200 px-2 py-2 text-right">{formatKg(cell.erdkk)}</td>
                        <td className="border border-slate-200 px-2 py-2 text-right font-semibold">{formatKg(cell.sk)}</td>
                        <td className="border border-slate-200 px-2 py-2 text-right text-emerald-700">{formatKg(cell.kartuTani)}</td>
                        <td className="border border-slate-200 px-2 py-2 text-right text-cyan-700">{formatKg(cell.ipubers)}</td>
                        <td className={`border border-slate-200 px-2 py-2 text-right font-semibold ${sisaSk < 0 ? 'text-rose-700' : 'text-slate-700'}`}>{formatKg(sisaSk)}</td>
                        <td className={`border border-slate-200 px-2 py-2 text-right font-semibold ${sisaErdkk < 0 ? 'text-rose-700' : 'text-slate-700'}`}>{formatKg(sisaErdkk)}</td>
                        <td className="border border-slate-200 px-2 py-2 text-right font-bold text-sky-800">{formatPercent(realized, cell.sk)}</td>
                      </React.Fragment>
                    );
                  })}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-900 font-black text-white">
                <td className="sticky bottom-0 left-0 z-20 border border-slate-600 bg-slate-900 px-2 py-2">TOTAL</td>
                <td className="sticky bottom-0 left-[180px] z-20 border border-slate-600 bg-slate-900 px-2 py-2">{summaries.length.toLocaleString('id-ID')} baris</td>
                {SK_DINAS_FERTILIZERS.map((fertilizer) => {
                  const cell = totals[fertilizer];
                  const realized = cell.kartuTani + cell.ipubers;
                  return (
                    <React.Fragment key={fertilizer}>
                      <td className="border border-slate-600 px-2 py-2 text-right">{formatKg(cell.erdkk)}</td>
                      <td className="border border-slate-600 px-2 py-2 text-right">{formatKg(cell.sk)}</td>
                      <td className="border border-slate-600 px-2 py-2 text-right">{formatKg(cell.kartuTani)}</td>
                      <td className="border border-slate-600 px-2 py-2 text-right">{formatKg(cell.ipubers)}</td>
                      <td className="border border-slate-600 px-2 py-2 text-right">{formatKg(cell.sk - realized)}</td>
                      <td className="border border-slate-600 px-2 py-2 text-right">{formatKg(cell.erdkk - realized)}</td>
                      <td className="border border-slate-600 px-2 py-2 text-right">{formatPercent(realized, cell.sk)}</td>
                    </React.Fragment>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
};
