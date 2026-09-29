import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  RefreshCw,
  CheckCircle2,
  Calendar,
  FileSpreadsheet,
  MapPin,
  Download,
  AlertCircle,
} from 'lucide-react';
import {
  TransaksiKartuTani,
  TransaksiIpubers,
  TransaksiSubTab,
} from '../types/transaksi';
import {
  calcImportStatsKartuTani,
  calcImportStatsIpubers,
  getBulanFromDate,
  BULAN_LIST,
  parseExcelTransaksiKartuTani,
  parseExcelTransaksiIpubers,
  downloadTemplateKartuTani,
  downloadTemplateIpubers,
} from '../utils/transaksiStorage';

interface ModalImportTransaksiProps {
  isOpen: boolean;
  onClose: () => void;
  type: TransaksiSubTab;
  fileName?: string;
  parsedKartuTani?: TransaksiKartuTani[];
  parsedIpubers?: TransaksiIpubers[];
  existingKartuTani: TransaksiKartuTani[];
  existingIpubers: TransaksiIpubers[];
  kabupatenList?: string[];
  defaultKabupaten?: string;
  defaultBulan?: string;
  onConfirmKartuTani: (
    records: TransaksiKartuTani[],
    mode: 'upsert' | 'replace_all'
  ) => void;
  onConfirmIpubers: (
    records: TransaksiIpubers[],
    mode: 'upsert' | 'replace_all'
  ) => void;
}

export const ModalImportTransaksi: React.FC<ModalImportTransaksiProps> = ({
  isOpen,
  onClose,
  type,
  fileName: initialFileName = '',
  parsedKartuTani: initialParsedKartuTani = [],
  parsedIpubers: initialParsedIpubers = [],
  existingKartuTani,
  existingIpubers,
  kabupatenList = [],
  defaultKabupaten = '',
  defaultBulan = '',
  onConfirmKartuTani,
  onConfirmIpubers,
}) => {
  const [importMode, setImportMode] = useState<'upsert' | 'replace_all'>('upsert');
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>(
    () => defaultKabupaten || kabupatenList[0] || 'Kabupaten Karawang'
  );
  const [isCustomKabupaten, setIsCustomKabupaten] = useState<boolean>(false);
  const [selectedBulan, setSelectedBulan] = useState<string>(
    () => defaultBulan || BULAN_LIST[new Date().getMonth()] || 'Januari'
  );

  const [currentFileName, setCurrentFileName] = useState<string>(initialFileName);
  const [rawKartuTani, setRawKartuTani] = useState<TransaksiKartuTani[]>(initialParsedKartuTani);
  const [rawIpubers, setRawIpubers] = useState<TransaksiIpubers[]>(initialParsedIpubers);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isKartuTani = type === 'kartu_tani';

  // Sync initial props when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setCurrentFileName(initialFileName);
    setRawKartuTani(initialParsedKartuTani);
    setRawIpubers(initialParsedIpubers);
    setErrorMsg(null);

    const initKab = defaultKabupaten || kabupatenList[0] || 'Kabupaten Karawang';
    setSelectedKabupaten(initKab);
    if (defaultBulan) {
      setSelectedBulan(defaultBulan);
    }
  }, [isOpen, initialFileName, initialParsedKartuTani, initialParsedIpubers, defaultKabupaten, defaultBulan, kabupatenList]);

  // Apply selected Kabupaten & Bulan to all parsed records
  const effectiveKartuTani = useMemo(() => {
    const cleanKab = selectedKabupaten.trim();
    const cleanBulan = selectedBulan.trim();
    return rawKartuTani.map((r) => ({
      ...r,
      kabupaten: cleanKab || r.kabupaten || 'Kabupaten Karawang',
      bulan: cleanBulan || r.bulan || getBulanFromDate(r.tglTebus),
    }));
  }, [rawKartuTani, selectedKabupaten, selectedBulan]);

  const effectiveIpubers = useMemo(() => {
    const cleanKab = selectedKabupaten.trim();
    const cleanBulan = selectedBulan.trim();
    return rawIpubers.map((r) => ({
      ...r,
      kabupaten: cleanKab || r.kabupaten || 'Kabupaten Karawang',
      bulan: cleanBulan || r.bulan || getBulanFromDate(r.tglTebus),
    }));
  }, [rawIpubers, selectedKabupaten, selectedBulan]);

  const stats = useMemo(() => {
    if (isKartuTani) {
      return calcImportStatsKartuTani(existingKartuTani, effectiveKartuTani);
    } else {
      return calcImportStatsIpubers(existingIpubers, effectiveIpubers);
    }
  }, [isKartuTani, existingKartuTani, existingIpubers, effectiveKartuTani, effectiveIpubers]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setIsParsing(true);
    try {
      if (isKartuTani) {
        const parsed = await parseExcelTransaksiKartuTani(
          file,
          selectedKabupaten.trim(),
          selectedBulan.trim()
        );
        if (!parsed || parsed.length === 0) {
          setErrorMsg('File Excel tidak memiliki baris data transaksi Kartu Tani yang valid.');
          setRawKartuTani([]);
        } else {
          setCurrentFileName(file.name);
          setRawKartuTani(parsed);
        }
      } else {
        const parsed = await parseExcelTransaksiIpubers(
          file,
          selectedKabupaten.trim(),
          selectedBulan.trim()
        );
        if (!parsed || parsed.length === 0) {
          setErrorMsg('File Excel tidak memiliki baris data transaksi i-Pubers yang valid.');
          setRawIpubers([]);
        } else {
          setCurrentFileName(file.name);
          setRawIpubers(parsed);
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membaca file Excel Transaksi.');
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirm = () => {
    if (!selectedKabupaten.trim()) {
      setErrorMsg('Silakan pilih atau ketik nama Kabupaten terlebih dahulu.');
      return;
    }
    if (!selectedBulan.trim()) {
      setErrorMsg('Silakan pilih Bulan terlebih dahulu.');
      return;
    }
    if (isKartuTani) {
      if (effectiveKartuTani.length === 0) {
        setErrorMsg('Silakan pilih file Excel Transaksi Kartu Tani terlebih dahulu.');
        return;
      }
      onConfirmKartuTani(effectiveKartuTani, importMode);
    } else {
      if (effectiveIpubers.length === 0) {
        setErrorMsg('Silakan pilih file Excel Transaksi i-Pubers terlebih dahulu.');
        return;
      }
      onConfirmIpubers(effectiveIpubers, importMode);
    }
    onClose();
  };

  const previewList = isKartuTani
    ? effectiveKartuTani.slice(0, 5)
    : effectiveIpubers.slice(0, 5);

  const hasRecords = isKartuTani
    ? effectiveKartuTani.length > 0
    : effectiveIpubers.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-teal-900 via-slate-900 to-emerald-950 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-white/10 text-emerald-300">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <span>Impor Data Excel Transaksi {isKartuTani ? 'Kartu Tani' : 'i-Pubers'}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                  {isKartuTani ? '17 Kolom Standar' : '20 Kolom Standar'}
                </span>
              </h3>
              <p className="text-xs text-slate-300">
                Pilih Kabupaten & Bulan penyaluran, lalu unggah file Excel transaksi
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Step 1: Pilih Kabupaten & Bulan */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                <span>1. Pilih Kabupaten & Bulan Transaksi</span>
              </div>
              {kabupatenList.length > 0 && (
                <button
                  type="button"
                  onClick={() => setIsCustomKabupaten((prev) => !prev)}
                  className="text-[11px] font-bold text-emerald-700 hover:text-emerald-800 underline cursor-pointer"
                >
                  {isCustomKabupaten
                    ? 'Pilih dari Daftar Kabupaten'
                    : '+ Ketik Kabupaten Baru'}
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Field Kabupaten */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Kabupaten <span className="text-rose-500">*</span>
                </label>
                {kabupatenList.length > 0 && !isCustomKabupaten ? (
                  <select
                    value={selectedKabupaten}
                    onChange={(e) => setSelectedKabupaten(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {kabupatenList.map((kab) => (
                      <option key={kab} value={kab}>
                        {kab}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={selectedKabupaten}
                    onChange={(e) => setSelectedKabupaten(e.target.value)}
                    placeholder="Contoh: Kabupaten Karawang"
                    className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                )}
              </div>

              {/* Field Bulan */}
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Bulan <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedBulan}
                  onChange={(e) => setSelectedBulan(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {BULAN_LIST.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Step 2: Pilih File Excel */}
          <div className="p-4 rounded-xl bg-emerald-50/50 border-2 border-dashed border-emerald-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>2. Pilih File Excel Transaksi ({isKartuTani ? 'Kartu Tani' : 'i-Pubers'})</span>
              </div>
              <p className="text-[11px] text-slate-600">
                {currentFileName ? (
                  <>
                    File terpilih:{' '}
                    <strong className="font-mono text-emerald-800">{currentFileName}</strong> (
                    {stats.total.toLocaleString('id-ID')} baris)
                  </>
                ) : isKartuTani ? (
                  'Format kolom: NO, KABUPATEN, KECAMATAN, KODE KIOS, NAMA KIOS, NIK, NAMA PETANI, UREA, NPK, SP36, ZA, NPK FORMULA, ORGANIK, ORGANIK CAIR, TGL TEBUS, TGL INPUT, STATUS'
                ) : (
                  'Format kolom: NO, KABUPATEN, KECAMATAN, NO TRANSAKSI, KODE KIOS, NAMA KIOS, POKTAN, NIK, NAMA PETANI, KOMODITAS, UREA, NPK, SP36, ZA, NPK FORMULA, ORGANIK, ORGANIK CAIR, TGL TEBUS, TGL INPUT, STATUS'
                )}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".xlsx,.xls,.csv"
                className="hidden"
              />
              <button
                type="button"
                onClick={() =>
                  isKartuTani ? downloadTemplateKartuTani() : downloadTemplateIpubers()
                }
                className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                title="Unduh Template Excel"
              >
                <Download className="w-3.5 h-3.5 text-emerald-600" />
                <span>Template</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isParsing}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{currentFileName ? 'Ganti File Excel' : 'Pilih File Excel'}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {hasRecords && (
            <>
              {/* Summary KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Total Baris File
                  </div>
                  <div className="text-xl font-black text-slate-900 mt-1 font-mono">
                    {stats.total.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[10px] text-slate-500">Baris terbaca</div>
                </div>

                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200">
                  <div className="text-[10px] font-bold text-amber-800 uppercase tracking-wider flex items-center gap-1">
                    <RefreshCw className="w-3 h-3" />
                    <span>Menimpa Data</span>
                  </div>
                  <div className="text-xl font-black text-amber-900 mt-1 font-mono">
                    {stats.willOverwrite.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[10px] text-amber-700">Data lama diperbarui</div>
                </div>

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                  <div className="text-[10px] font-bold text-emerald-800 uppercase tracking-wider flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Data Baru</span>
                  </div>
                  <div className="text-xl font-black text-emerald-900 mt-1 font-mono">
                    {stats.willInsert.toLocaleString('id-ID')}
                  </div>
                  <div className="text-[10px] text-emerald-700">Baris ditambahkan</div>
                </div>

                <div className="p-3 bg-blue-50 rounded-xl border border-blue-200">
                  <div className="text-[10px] font-bold text-blue-800 uppercase tracking-wider flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    <span>Kabupaten & Bulan</span>
                  </div>
                  <div className="text-xs font-bold text-blue-900 mt-1 truncate">
                    {selectedBulan}
                  </div>
                  <div className="text-[10px] text-blue-700 truncate">{selectedKabupaten}</div>
                </div>
              </div>

              {/* Overwrite Options */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="text-xs font-black text-slate-800 uppercase tracking-wider">
                  Pilihan Penanganan & Penimpaan Data
                </div>

                <div className="space-y-2">
                  <label className="flex items-start gap-3 p-3 bg-white rounded-lg border border-emerald-300 shadow-2xs cursor-pointer hover:border-emerald-500 transition">
                    <input
                      type="radio"
                      name="importMode"
                      value="upsert"
                      checked={importMode === 'upsert'}
                      onChange={() => setImportMode('upsert')}
                      className="mt-0.5 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
                        <span>Timpa Data yang Sudah Ada & Tambah Data Baru (Rekomendasi)</span>
                        <span className="px-1.5 py-0.5 text-[9px] bg-emerald-100 text-emerald-800 rounded font-semibold">
                          Otomatis
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Jika ditemukan data dengan NIK & Bulan/Tanggal Penebusan yang sama, data lama
                        akan langsung <strong>ditimpa/diperbarui</strong> dengan angka terbaru dari
                        Excel. Data yang belum ada akan ditambahkan.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 bg-white rounded-lg border border-slate-200 cursor-pointer hover:border-slate-400 transition">
                    <input
                      type="radio"
                      name="importMode"
                      value="replace_all"
                      checked={importMode === 'replace_all'}
                      onChange={() => setImportMode('replace_all')}
                      className="mt-0.5 text-amber-600 focus:ring-amber-500"
                    />
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
                        <span>Ganti / Timpa Seluruh Data Transaksi</span>
                        <span className="px-1.5 py-0.5 text-[9px] bg-amber-100 text-amber-800 rounded font-semibold">
                          Hapus & Ganti Semua
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Mengosongkan seluruh data transaksi lama pada modul ini dan menggantikannya
                        sepenuhnya dengan {stats.total} baris data yang baru diunggah.
                      </p>
                    </div>
                  </label>
                </div>
              </div>

              {/* Preview Table */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                  <span className="flex items-center gap-1.5">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                    <span>Contoh Pratinjau 5 Baris Pertama Terbaca</span>
                  </span>
                  <span className="text-[11px] text-slate-500 font-normal">
                    Menampilkan 5 dari {stats.total} data
                  </span>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead className="bg-slate-100 text-slate-700 text-[10px] font-black uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2 text-center">Status</th>
                        <th className="px-3 py-2">Kabupaten</th>
                        <th className="px-3 py-2">Kecamatan</th>
                        <th className="px-3 py-2 font-mono">NIK</th>
                        <th className="px-3 py-2">Nama Petani</th>
                        <th className="px-3 py-2">Bulan</th>
                        <th className="px-3 py-2 font-mono">Tgl Tebus</th>
                        <th className="px-3 py-2 text-right">Urea (Kg)</th>
                        <th className="px-3 py-2 text-right">NPK (Kg)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewList.map((row: any, idx: number) => {
                        const month = row.bulan || getBulanFromDate(row.tglTebus);
                        let willOver = false;
                        if (isKartuTani) {
                          willOver = existingKartuTani.some(
                            (ex) =>
                              ex.nik &&
                              row.nik &&
                              ex.nik.trim() === row.nik.trim() &&
                              ((ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase() ===
                                month.toLowerCase() ||
                                ex.tglTebus === row.tglTebus)
                          );
                        } else {
                          willOver = existingIpubers.some(
                            (ex) =>
                              (row.noTransaksi &&
                                ex.noTransaksi &&
                                ex.noTransaksi.trim().toLowerCase() ===
                                  row.noTransaksi.trim().toLowerCase()) ||
                              (ex.nik &&
                                row.nik &&
                                ex.nik.trim() === row.nik.trim() &&
                                ((ex.bulan || getBulanFromDate(ex.tglTebus)).toLowerCase() ===
                                  month.toLowerCase() ||
                                  ex.tglTebus === row.tglTebus))
                          );
                        }

                        return (
                          <tr key={idx} className="hover:bg-slate-50 font-medium">
                            <td className="px-3 py-2 text-center">
                              {willOver ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                  <RefreshCw className="w-2.5 h-2.5" />
                                  <span>Menimpa</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                  <CheckCircle2 className="w-2.5 h-2.5" />
                                  <span>Baru</span>
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 font-bold text-slate-800">{row.kabupaten}</td>
                            <td className="px-3 py-2 text-slate-700">{row.kecamatan}</td>
                            <td className="px-3 py-2 font-mono text-slate-800">{row.nik}</td>
                            <td className="px-3 py-2 font-bold text-slate-900">{row.namaPetani}</td>
                            <td className="px-3 py-2">
                              <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 font-bold text-[10px]">
                                {month}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-mono text-slate-600">{row.tglTebus}</td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-emerald-800">
                              {row.urea?.toLocaleString('id-ID') || 0}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-teal-800">
                              {row.npk?.toLocaleString('id-ID') || 0}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <div className="text-xs text-slate-500">
            Data otomatis disimpan secara real-time ke Firebase Cloud sesuai Kabupaten & Bulan yang dipilih.
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition cursor-pointer"
            >
              Batal
            </button>
            <button
              onClick={handleConfirm}
              disabled={!hasRecords}
              className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 disabled:pointer-events-none text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md shadow-emerald-950/20 transition cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>
                {importMode === 'upsert' ? 'Konfirmasi & Import Data' : 'Ganti Seluruh Data'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
