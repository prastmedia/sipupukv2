import React, { useState, useMemo, useRef, useEffect } from 'react';
import { FarmerHarvestLoader } from './FarmerHarvestLoader';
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
  Loader2,
  Layers,
} from 'lucide-react';
import {
  TransaksiKartuTani,
  TransaksiIpubers,
  TransaksiSubTab,
} from '../types/transaksi';
import {
  calcImportStatsKartuTaniInBatches,
  calcImportStatsIpubersInBatches,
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
  isLockedKabupaten?: boolean;
  onConfirmKartuTani: (
    records: TransaksiKartuTani[],
    mode: 'upsert' | 'replace_scope' | 'replace_all',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => void | Promise<void>;
  onConfirmIpubers: (
    records: TransaksiIpubers[],
    mode: 'upsert' | 'replace_scope' | 'replace_all',
    onProgress?: (processed: number, total: number, phase: string) => void
  ) => void | Promise<void>;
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
  isLockedKabupaten = false,
  onConfirmKartuTani,
  onConfirmIpubers,
}) => {
  const [importMode, setImportMode] = useState<'upsert' | 'replace_scope' | 'replace_all'>('upsert');
  const [selectedKabupaten, setSelectedKabupaten] = useState<string>(
    () => defaultKabupaten || kabupatenList[0] || 'Kabupaten Karawang'
  );
  const [isCustomKabupaten, setIsCustomKabupaten] = useState<boolean>(false);
  const [selectedBulan, setSelectedBulan] = useState<string>(
    () => defaultBulan || 'AUTO'
  );

  const [currentFileName, setCurrentFileName] = useState<string>(initialFileName);
  const [rawKartuTani, setRawKartuTani] = useState<TransaksiKartuTani[]>(initialParsedKartuTani);
  const [rawIpubers, setRawIpubers] = useState<TransaksiIpubers[]>(initialParsedIpubers);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [isSavingImport, setIsSavingImport] = useState<boolean>(false);
  const [isCalculatingStats, setIsCalculatingStats] = useState<boolean>(false);
  const [parseProgress, setParseProgress] = useState<{
    processed: number;
    total: number;
    phase: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isKartuTani = type === 'kartu_tani';

  // Sync initial props when modal opens
  useEffect(() => {
    if (!isOpen) return;
    setCurrentFileName(initialFileName);
    setRawKartuTani(initialParsedKartuTani);
    setRawIpubers(initialParsedIpubers);
    setErrorMsg(null);
    setParseProgress(null);

    const initKab = defaultKabupaten || kabupatenList[0] || 'Kabupaten Karawang';
    setSelectedKabupaten(initKab);
    setIsCustomKabupaten(false);
    if (defaultBulan) {
      setSelectedBulan(defaultBulan);
    }
  }, [
    isOpen,
    initialFileName,
    initialParsedKartuTani,
    initialParsedIpubers,
    defaultKabupaten,
    defaultBulan,
    kabupatenList,
  ]);

  // Apply selected Kabupaten & Bulan to all parsed records (preserves per-row Bulan when AUTO is selected)
  const effectiveKartuTani = useMemo(() => {
    if (rawKartuTani.length === 0) return rawKartuTani;
    const cleanKab = selectedKabupaten.trim() || 'Kabupaten Karawang';
    const cleanBulan = selectedBulan.trim() || 'AUTO';
    const isAutoBulan = cleanBulan.toUpperCase() === 'AUTO';

    if (
      rawKartuTani[0].kabupaten === cleanKab &&
      (isAutoBulan || rawKartuTani[0].bulan === cleanBulan)
    ) {
      return rawKartuTani;
    }
    return rawKartuTani.map((r) => ({
      ...r,
      kabupaten: cleanKab,
      bulan: isAutoBulan ? r.bulan || getBulanFromDate(r.tglTebus) : cleanBulan,
    }));
  }, [rawKartuTani, selectedKabupaten, selectedBulan]);

  const effectiveIpubers = useMemo(() => {
    if (rawIpubers.length === 0) return rawIpubers;
    const cleanKab = selectedKabupaten.trim() || 'Kabupaten Karawang';
    const cleanBulan = selectedBulan.trim() || 'AUTO';
    const isAutoBulan = cleanBulan.toUpperCase() === 'AUTO';

    if (
      rawIpubers[0].kabupaten === cleanKab &&
      (isAutoBulan || rawIpubers[0].bulan === cleanBulan)
    ) {
      return rawIpubers;
    }
    return rawIpubers.map((r) => ({
      ...r,
      kabupaten: cleanKab,
      bulan: isAutoBulan ? r.bulan || getBulanFromDate(r.tglTebus) : cleanBulan,
    }));
  }, [rawIpubers, selectedKabupaten, selectedBulan]);

  const [stats, setStats] = useState({
    total: 0, willOverwrite: 0, willInsert: 0, detectedMonths: [] as string[],
  });

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setStats({ total: 0, willOverwrite: 0, willInsert: 0, detectedMonths: [] });
    const list = isKartuTani ? effectiveKartuTani : effectiveIpubers;
    if (list.length === 0) {
      setIsCalculatingStats(false);
      return;
    }
    setIsCalculatingStats(true);
    const calculate = async () => {
      setParseProgress({ processed: 0, total: list.length, phase: 'Menyiapkan indeks kecocokan data lama...' });
      try {
        const result = isKartuTani
          ? await calcImportStatsKartuTaniInBatches(existingKartuTani, effectiveKartuTani,
              (processed, total, phase) => !cancelled && setParseProgress({ processed, total, phase }))
          : await calcImportStatsIpubersInBatches(existingIpubers, effectiveIpubers,
              (processed, total, phase) => !cancelled && setParseProgress({ processed, total, phase }));
        if (!cancelled) setStats(result);
      } catch (error) {
        if (!cancelled) setErrorMsg(error instanceof Error ? error.message : 'Gagal menghitung kecocokan transaksi.');
      } finally {
        if (!cancelled) {
          setParseProgress(null);
          setIsCalculatingStats(false);
        }
      }
    };
    void calculate();
    return () => { cancelled = true; };
  }, [isOpen, isKartuTani, existingKartuTani, existingIpubers, effectiveKartuTani, effectiveIpubers]);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setErrorMsg(null);
    setIsParsing(true);
    const parseBulan = files.length > 1 ? 'AUTO' : selectedBulan.trim();
    if (files.length > 1) setSelectedBulan('AUTO');
    setParseProgress({ processed: 0, total: 100, phase: 'Membaca file Excel...' });
    try {
      const allKartuTani: TransaksiKartuTani[] = [];
      const allIpubers: TransaksiIpubers[] = [];
      let emptyFiles = 0;
      for (let fileIndex = 0; fileIndex < files.length; fileIndex++) {
        const file = files[fileIndex];
        const filePrefix = `File ${fileIndex + 1}/${files.length} — ${file.name}: `;
        if (isKartuTani) {
          const parsed = await parseExcelTransaksiKartuTani(
            file,
            selectedKabupaten.trim(),
            parseBulan,
            (processed, total, phase) => {
              setParseProgress({ processed, total, phase: filePrefix + phase });
            }
          );
          if (parsed?.length) allKartuTani.push(...parsed);
          else emptyFiles++;
        } else {
          const parsed = await parseExcelTransaksiIpubers(
            file,
            selectedKabupaten.trim(),
            parseBulan,
            (processed, total, phase) => {
              setParseProgress({ processed, total, phase: filePrefix + phase });
            }
          );
          if (parsed?.length) allIpubers.push(...parsed);
          else emptyFiles++;
        }
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      setCurrentFileName(files.map((file) => file.name).join(', '));
      if (isKartuTani) {
        if (allKartuTani.length === 0) {
          setErrorMsg('Semua file Excel tidak memiliki baris transaksi Kartu Tani yang valid.');
          setRawKartuTani([]);
        } else {
          setRawKartuTani(allKartuTani);
          if (emptyFiles) setErrorMsg(`${emptyFiles} file tidak berisi transaksi valid dan dilewati.`);
        }
      } else if (allIpubers.length === 0) {
        setErrorMsg('Semua file Excel tidak memiliki baris transaksi i-Pubers yang valid.');
        setRawIpubers([]);
      } else {
        setRawIpubers(allIpubers);
        if (emptyFiles) setErrorMsg(`${emptyFiles} file tidak berisi transaksi valid dan dilewati.`);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Gagal membaca file Excel Transaksi.');
    } finally {
      setIsParsing(false);
      setParseProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleConfirm = async () => {
    if (isSavingImport) return;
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
      setIsSavingImport(true);
      await new Promise((r) => setTimeout(r, 380));
      try {
        await onConfirmKartuTani(effectiveKartuTani, importMode, (processed, total, phase) => {
          setParseProgress({ processed, total, phase });
        });
      } catch (error) {
        setErrorMsg(error instanceof Error ? error.message : 'Gagal menyimpan transaksi Kartu Tani.');
        setIsSavingImport(false);
        return;
      }
      setParseProgress(null);
      setIsSavingImport(false);
    } else {
      if (effectiveIpubers.length === 0) {
        setErrorMsg('Silakan pilih file Excel Transaksi i-Pubers terlebih dahulu.');
        return;
      }
      setIsSavingImport(true);
      await new Promise((r) => setTimeout(r, 380));
      try {
        await onConfirmIpubers(effectiveIpubers, importMode, (processed, total, phase) => {
          setParseProgress({ processed, total, phase });
        });
      } catch (error) {
        setErrorMsg(error instanceof Error ? error.message : 'Gagal menyimpan transaksi i-Pubers.');
        setIsSavingImport(false);
        return;
      }
      setParseProgress(null);
      setIsSavingImport(false);
    }
    onClose();
  };

  const previewList = isKartuTani
    ? effectiveKartuTani.slice(0, 5)
    : effectiveIpubers.slice(0, 5);

  const hasRecords = isKartuTani
    ? effectiveKartuTani.length > 0
    : effectiveIpubers.length > 0;

  const progressPercent =
    parseProgress && parseProgress.total > 0
      ? Math.min(100, Math.round((parseProgress.processed / parseProgress.total) * 100))
      : 0;

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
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
                  {isKartuTani ? '17 Kolom • High-Speed' : '20 Kolom • High-Speed'}
                </span>
              </h3>
              <p className="text-xs text-slate-300">
                Mendukung impor puluhan hingga ratusan ribu baris secara cepat per Kabupaten &amp; Bulan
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
                <span>1. Pilih Kabupaten &amp; Bulan Transaksi</span>
              </div>
              {kabupatenList.length > 0 && !isLockedKabupaten && (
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
                {isLockedKabupaten ? (
                  <input
                    type="text"
                    value={selectedKabupaten}
                    disabled
                    className="w-full px-3 py-2 bg-slate-100 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 cursor-not-allowed"
                  />
                ) : kabupatenList.length > 0 && !isCustomKabupaten ? (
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
                  Periode Bulan / Musim Tanam <span className="text-rose-500">*</span>
                </label>
                <select
                  value={selectedBulan}
                  onChange={(e) => setSelectedBulan(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="AUTO">Otomatis (Sesuai Tgl Tebus / Kolom Bulan Excel)</option>
                  <optgroup label="Musim Tanam 1 (MT1: Januari - April)">
                    {BULAN_LIST.slice(0, 4).map((b) => (
                      <option key={b} value={b}>
                        {b} (MT1)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Musim Tanam 2 (MT2: Mei - Agustus)">
                    {BULAN_LIST.slice(4, 8).map((b) => (
                      <option key={b} value={b}>
                        {b} (MT2)
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Musim Tanam 3 (MT3: September - Desember)">
                    {BULAN_LIST.slice(8, 12).map((b) => (
                      <option key={b} value={b}>
                        {b} (MT3)
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>
          </div>

          {/* Step 2: Pilih File Excel */}
          <div className="p-4 rounded-xl bg-emerald-50/50 border-2 border-dashed border-emerald-300 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                  <span>
                    2. Pilih File Excel Transaksi ({isKartuTani ? 'Kartu Tani' : 'i-Pubers'})
                  </span>
                </div>
                <p className="text-[11px] text-slate-600">
                  {currentFileName ? (
                    <>
                      File terpilih:{' '}
                      <strong className="font-mono text-emerald-800">{currentFileName}</strong> (
                      {stats.total.toLocaleString('id-ID')} baris siap diimpor)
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
                  multiple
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
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  {isParsing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isParsing
                      ? 'Memproses File...'
                      : currentFileName
                      ? 'Ganti File Excel'
                      : 'Pilih Banyak File Excel'}
                  </span>
                </button>
              </div>
            </div>

            {/* Live Progress Bar for Large Excel Files or Saving */}
            {(isParsing || isSavingImport) && (
              <div className="p-3 rounded-xl bg-white border border-emerald-200 animate-fade-in">
                <FarmerHarvestLoader
                  compact
                  label={isSavingImport ? 'Menyimpan transaksi ke database lokal...' : parseProgress?.phase || 'Membaca file transaksi...'}
                  progress={!isSavingImport ? progressPercent : undefined}
                />
              </div>
            )}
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
                  <div className="text-[10px] text-slate-500">Baris siap disimpan</div>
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
                    <span>Partisi Database</span>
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
                  Pilihan Penanganan &amp; Sinkronisasi Partisi Database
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
                        <span>Timpa Data yang Sudah Ada &amp; Tambah Data Baru (Rekomendasi)</span>
                        <span className="px-1.5 py-0.5 text-[9px] bg-emerald-100 text-emerald-800 rounded font-semibold">
                          Indeks O(1) Cepat
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Mencocokkan No Transaksi / NIK &amp; Bulan secara instan. Data lama yang cocok akan{' '}
                        <strong>diperbarui</strong> dan baris baru langsung ditambahkan.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-3 p-3 bg-white rounded-lg border border-blue-200 cursor-pointer hover:border-blue-400 transition">
                    <input
                      type="radio"
                      name="importMode"
                      value="replace_scope"
                      checked={importMode === 'replace_scope'}
                      onChange={() => setImportMode('replace_scope')}
                      className="mt-0.5 text-blue-600 focus:ring-blue-500"
                    />
                    <div className="space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
                        <span>
                          Ganti Data Partisi {selectedKabupaten} ({selectedBulan}) Saja
                        </span>
                        <span className="px-1.5 py-0.5 text-[9px] bg-blue-100 text-blue-800 rounded font-semibold flex items-center gap-1">
                          <Layers className="w-2.5 h-2.5" />
                          <span>Per Kabupaten &amp; Bulan</span>
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Mengganti seluruh data transaksi pada <strong>{selectedKabupaten}</strong> bulan{' '}
                        <strong>{selectedBulan}</strong> dengan {stats.total.toLocaleString('id-ID')} baris baru, tanpa mengubah data Kabupaten atau Bulan lainnya.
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
                          Hapus &amp; Ganti Semua
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        Mengosongkan seluruh data transaksi lama pada modul ini dan menggantikannya
                        sepenuhnya dengan {stats.total.toLocaleString('id-ID')} baris data yang baru diunggah.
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
                    Menampilkan 5 dari {stats.total.toLocaleString('id-ID')} data
                  </span>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left text-xs whitespace-nowrap">
                    <thead className="bg-slate-100 text-slate-700 text-[10px] font-black uppercase border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Kabupaten</th>
                        <th className="px-3 py-2">Kecamatan</th>
                        {!isKartuTani && <th className="px-3 py-2 font-mono">No Transaksi</th>}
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
                        return (
                          <tr key={idx} className="hover:bg-slate-50 font-medium">
                            <td className="px-3 py-2 font-bold text-slate-800">{row.kabupaten}</td>
                            <td className="px-3 py-2 text-slate-700">{row.kecamatan}</td>
                            {!isKartuTani && (
                              <td className="px-3 py-2 font-mono text-slate-700">
                                {row.noTransaksi}
                              </td>
                            )}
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
            Disimpan otomatis ke IndexedDB lokal &amp; partisi kompresi MariaDB MariaDB ({selectedKabupaten} • {selectedBulan}).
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
              disabled={!hasRecords || isParsing || isSavingImport || isCalculatingStats}
              className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 disabled:opacity-50 disabled:pointer-events-none text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md shadow-emerald-950/20 transition cursor-pointer"
            >
              {isSavingImport ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Sedang Memuat &amp; Menyimpan...</span>
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" />
                  <span>
                    Simpan &amp; Sinkronkan ({stats.total.toLocaleString('id-ID')} Baris)
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
