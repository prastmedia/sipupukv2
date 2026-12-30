import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  FileText,
  Download,
  MapPin,
  Building2,
  AlertTriangle,
  Info,
  RefreshCw,
} from 'lucide-react';
import { PetaniRecord } from '../types/fertilizer';
import { parseExcelOrCsvFile, downloadEmptyTemplate } from '../utils/excelHandler';
import { resolveKiosName } from '../utils/kiosUtils';
import { RegisteredWilayah, isSameKabupaten, isSameKecamatan } from '../utils/wilayahUtils';
import { RegisteredDesa, lookupDesaByKode } from '../utils/desaUtils';

interface ModalImportProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete: (records: PetaniRecord[], replaceMode: boolean) => void;
  registeredWilayah?: RegisteredWilayah[];
  registeredDesa?: RegisteredDesa[];
  defaultKabupaten?: string;
  defaultKecamatan?: string;
  isLockedKabupaten?: boolean;
}

export const ModalImport: React.FC<ModalImportProps> = ({
  isOpen,
  onClose,
  onImportComplete,
  registeredWilayah = [],
  registeredDesa = [],
  defaultKabupaten = '',
  defaultKecamatan = '',
  isLockedKabupaten = false,
}) => {
  // Available registered Kabupatens
  const registeredKabupatens = useMemo(() => {
    const fromWilayah = Array.from(
      new Set(registeredWilayah.map((w) => w.namaKabupaten.trim()).filter(Boolean))
    ).sort();
    if (isLockedKabupaten && defaultKabupaten) {
      return [defaultKabupaten];
    }
    return fromWilayah;
  }, [registeredWilayah, isLockedKabupaten, defaultKabupaten]);

  const [isCustomWilayah, setIsCustomWilayah] = useState<boolean>(false);
  const [namaKabupaten, setNamaKabupaten] = useState<string>(
    () => defaultKabupaten || registeredKabupatens[0] || 'Kabupaten Karawang'
  );
  const [namaKecamatan, setNamaKecamatan] = useState<string>(
    () => defaultKecamatan || ''
  );

  // Available registered Kecamatans under selected Kabupaten
  const registeredKecamatans = useMemo(() => {
    const activeKab = namaKabupaten || defaultKabupaten || registeredKabupatens[0] || '';
    if (!activeKab) return [];
    return Array.from(
      new Set(
        registeredWilayah
          .filter((w) => isSameKabupaten(w.namaKabupaten, activeKab))
          .map((w) => w.namaKecamatan.trim())
          .filter(Boolean)
      )
    ).sort();
  }, [registeredWilayah, namaKabupaten, defaultKabupaten, registeredKabupatens]);

  // Whenever the modal opens or defaultKabupaten/defaultKecamatan changes from the active Kecamatan menu,
  // automatically synchronize Kabupaten Terdaftar & Kecamatan Terdaftar to match the active menu
  React.useEffect(() => {
    if (!isOpen) return;

    const matchedKab =
      (defaultKabupaten
        ? registeredKabupatens.find((k) => isSameKabupaten(k, defaultKabupaten))
        : undefined) ||
      defaultKabupaten ||
      registeredKabupatens[0] ||
      '';

    if (matchedKab) {
      setNamaKabupaten(matchedKab);
    }

    const kecsInKab = Array.from(
      new Set(
        registeredWilayah
          .filter((w) => isSameKabupaten(w.namaKabupaten, matchedKab))
          .map((w) => w.namaKecamatan.trim())
          .filter(Boolean)
      )
    ).sort();

    const matchedKec =
      (defaultKecamatan
        ? kecsInKab.find((k) => isSameKecamatan(k, defaultKecamatan))
        : undefined) ||
      (defaultKecamatan && kecsInKab.length === 0 ? defaultKecamatan : '') ||
      kecsInKab[0] ||
      defaultKecamatan ||
      '';

    setNamaKecamatan(matchedKec);
  }, [isOpen, defaultKabupaten, defaultKecamatan, registeredKabupatens, registeredWilayah]);

  // Keep Kecamatan valid if user manually switches Kabupaten inside the modal
  React.useEffect(() => {
    if (!isOpen || isCustomWilayah) return;
    if (registeredKecamatans.length > 0) {
      const existsInCurrentKab = registeredKecamatans.some((k) =>
        isSameKecamatan(k, namaKecamatan)
      );
      if (!existsInCurrentKab) {
        const matchDefaultKec = defaultKecamatan
          ? registeredKecamatans.find((k) => isSameKecamatan(k, defaultKecamatan))
          : undefined;
        setNamaKecamatan(matchDefaultKec || registeredKecamatans[0]);
      }
    }
  }, [registeredKecamatans, namaKecamatan, defaultKecamatan, isOpen, isCustomWilayah]);

  const [file, setFile] = useState<File | null>(null);
  const [isBatchImport, setIsBatchImport] = useState(false);
  const [batchSummary, setBatchSummary] = useState<{ fileName: string; kecamatan: string; count: number }[]>([]);
  const [previewRecords, setPreviewRecords] = useState<PetaniRecord[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSavingImport, setIsSavingImport] = useState(false);
  const [parseProgress, setParseProgress] = useState<{
    processed: number;
    total: number;
    phase: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [replaceMode, setReplaceMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const hasRegisteredWilayah = registeredWilayah.length > 0 && registeredKabupatens.length > 0;
  const showCustomInputs = !hasRegisteredWilayah || isCustomWilayah;

  const processFile = async (selectedFile: File, kab: string, kec: string) => {
    setErrorMsg('');
    setIsProcessing(true);
    setParseProgress({ processed: 0, total: 100, phase: 'Membaca file Excel e-RDKK...' });

    try {
      const records = await parseExcelOrCsvFile(
        selectedFile,
        kab.trim(),
        kec.trim(),
        (processed, total, phase) => {
          setParseProgress({ processed, total, phase });
        }
      );
      if (records.length === 0) {
        throw new Error('Tidak ada baris data valid yang berhasil dibaca.');
      }
      if (!namaKabupaten.trim() && records[0]?.kabupaten) {
        setNamaKabupaten(records[0].kabupaten);
      }
      if (!namaKecamatan.trim() && records[0]?.kecamatan) {
        setNamaKecamatan(records[0].kecamatan);
      }
      setPreviewRecords(records);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memproses file. Pastikan format kolom sesuai.');
      setPreviewRecords([]);
    } finally {
      setIsProcessing(false);
      setParseProgress(null);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    if (!selectedFiles.length) return;
    setErrorMsg(''); setPreviewRecords([]); setBatchSummary([]);
    setIsBatchImport(selectedFiles.length > 1);
    if (selectedFiles.length > 1) {
      setFile(null); setIsProcessing(true);
      setParseProgress({ processed: 0, total: selectedFiles.length, phase: 'Memvalidasi nama dan membaca batch e-RDKK...' });
      try {
        const kab = (namaKabupaten.trim() || registeredKabupatens[0] || defaultKabupaten || '').trim();
        if (!kab) throw new Error('Kabupaten target belum ditentukan.');
        const kecamatanList = registeredWilayah.filter(w => isSameKabupaten(w.namaKabupaten, kab)).map(w => w.namaKecamatan.trim()).filter(Boolean);
        const seen = new Set<string>(); const allRecords: PetaniRecord[] = [];
        const summaries: { fileName: string; kecamatan: string; count: number }[] = [];
        for (let i = 0; i < selectedFiles.length; i++) {
          const currentFile = selectedFiles[i];
          const stem = currentFile.name.replace(/\.(xlsx|xls|csv)$/i, '');
          const matchedKecamatan = kecamatanList.find(k => k.toLocaleLowerCase('id-ID') === stem.toLocaleLowerCase('id-ID'));
          if (!matchedKecamatan) throw new Error('Nama file "' + currentFile.name + '" tidak sama dengan nama kecamatan terdaftar di ' + kab + '.');
          const key = matchedKecamatan.toLocaleLowerCase('id-ID');
          if (seen.has(key)) throw new Error('Terdapat lebih dari satu file untuk Kecamatan ' + matchedKecamatan + '.');
          seen.add(key);
          const parsed = await parseExcelOrCsvFile(currentFile, kab, matchedKecamatan);
          if (!parsed.length) throw new Error('File ' + currentFile.name + ' tidak memiliki data petani valid.');
          allRecords.push(...parsed.map(record => ({ ...record, kabupaten: kab, kecamatan: matchedKecamatan })));
          summaries.push({ fileName: currentFile.name, kecamatan: matchedKecamatan, count: parsed.length });
          setParseProgress({ processed: i + 1, total: selectedFiles.length, phase: 'Selesai membaca ' + currentFile.name });
        }
        setBatchSummary(summaries); setPreviewRecords(allRecords);
      } catch (err: any) {
        setErrorMsg(err?.message || 'Batch import gagal divalidasi. Tidak ada data yang disimpan.');
        setBatchSummary([]); setPreviewRecords([]);
      } finally { setIsProcessing(false); setParseProgress(null); e.target.value = ''; }
      return;
    }
    const selected = selectedFiles[0];
    if (!selected) return;
    setFile(selected);
    const effectiveKab = namaKabupaten.trim() || registeredKabupatens[0] || defaultKabupaten || '';
    const effectiveKec = namaKecamatan.trim() || registeredKecamatans[0] || defaultKecamatan || '';
    await processFile(selected, effectiveKab, effectiveKec);
  };

  const handleKabupatenChange = (val: string) => {
    setNamaKabupaten(val);
  };

  const handleKecamatanChange = (val: string) => {
    setNamaKecamatan(val);
  };

  const handleConfirmImport = async () => {
    if (previewRecords.length === 0 || isSavingImport) return;
    setIsSavingImport(true);
    await new Promise((r) => setTimeout(r, 380));

    const fallbackKab =
      namaKabupaten.trim() || registeredKabupatens[0] || defaultKabupaten || 'Kabupaten Karawang';
    const fallbackKec =
      namaKecamatan.trim() || registeredKecamatans[0] || defaultKecamatan || 'Kecamatan Umum';
    const explicitKab = namaKabupaten.trim();
    const explicitKec = namaKecamatan.trim();

    // Cache Desa lookups in a Map for O(1) resolution across large imports.
    // Process in short batches so the browser can paint progress and remain responsive.
    const desaCache = new Map<string, string>();
    const finalizedRecords: PetaniRecord[] = [];
    const chunkSize = 3000;

    for (let start = 0; start < previewRecords.length; start += chunkSize) {
      const end = Math.min(start + chunkSize, previewRecords.length);
      for (let index = start; index < end; index++) {
        const r = previewRecords[index];
        const targetKab = explicitKab || r.kabupaten || fallbackKab;
        const targetKec = isBatchImport ? (r.kecamatan || '') : (explicitKec || r.kecamatan || fallbackKec);

        let resolvedKodeDesa = r.kodeDesa || '';
        if (resolvedKodeDesa && registeredDesa.length > 0) {
          const cacheKey = `${targetKab}|${targetKec}|${resolvedKodeDesa}`;
          const cached = desaCache.get(cacheKey);
          if (cached !== undefined) {
            resolvedKodeDesa = cached;
          } else {
            const desaMatch = lookupDesaByKode(
              resolvedKodeDesa,
              targetKab,
              targetKec,
              registeredDesa
            );
            if (
              desaMatch &&
              desaMatch.namaDesa &&
              !resolvedKodeDesa.toLowerCase().includes(desaMatch.namaDesa.toLowerCase())
            ) {
              resolvedKodeDesa = `${desaMatch.kodeDesa} - ${desaMatch.namaDesa}`;
            }
            desaCache.set(cacheKey, resolvedKodeDesa);
          }
        }

        finalizedRecords.push({
          ...r,
          kabupaten: targetKab,
          kecamatan: targetKec,
          kodeDesa: resolvedKodeDesa,
        });
      }

      setParseProgress({
        processed: end,
        total: previewRecords.length,
        phase: `Menyiapkan ${end.toLocaleString('id-ID')} dari ${previewRecords.length.toLocaleString('id-ID')} data untuk disimpan...`,
      });
      if (end < previewRecords.length) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    setParseProgress(null);

    onImportComplete(finalizedRecords, isBatchImport ? false : replaceMode);
    setIsSavingImport(false);
    onClose();
  };

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-5 bg-emerald-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-800 text-emerald-300">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Import Data e-RDKK & Tambah Kecamatan</h3>
              <p className="text-xs text-emerald-200">
                Otomatis mendaftarkan Kecamatan baru dan memilah alokasi pupuk per Kabupaten & Kecamatan
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-emerald-200 hover:text-white flex items-center justify-center transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {/* Template helper banner */}
          <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-2xl flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-extrabold text-slate-900">Format Resmi Standar e-RDKK (34 Kolom)</div>
                <div className="text-[11px] text-slate-600">
                  Mendukung template 34 kolom e-RDKK Kementan maupun file dengan kolom Kabupaten &amp; Kecamatan tambahan.
                </div>
              </div>
            </div>
            <button
              onClick={() => downloadEmptyTemplate()}
              className="text-xs font-bold text-emerald-800 hover:text-emerald-950 flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-100/90 hover:bg-emerald-200 border border-emerald-300/80 transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Template e-RDKK 34 Kolom</span>
            </button>
          </div>

          {/* Mapping Guide Notice */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
            <div className="font-bold text-slate-800 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
              <span>Aturan Penyelarasan Kolom e-RDKK:</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-600 pt-1">
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <strong className="text-purple-700">Nama Kios Pengecer</strong> = <span className="font-semibold text-slate-800">Nama PPTS</span> (Pengecer Resmi)
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <strong className="text-emerald-700">Nama Poktan</strong> = <span className="font-semibold text-slate-800">Nama Poktan atau Kelompok tani</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <strong className="text-blue-700">KTP</strong> = <span className="font-semibold text-slate-800">Nomor Induk Kependudukan (NIK 16 Digit)</span>
              </div>
              <div className="bg-white p-2 rounded-lg border border-slate-200">
                <strong className="text-amber-700">MT1, MT2, MT3</strong> = <span className="font-semibold text-slate-800">5 Jenis Pupuk (Urea, NPK, NPK Formula, Organik, ZA)</span>
              </div>
            </div>
          </div>

          {/* Form Wilayah: Select Registered Kabupaten & Kecamatan OR Type New Wilayah Directly */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
                <MapPin className="w-4 h-4 text-emerald-600" />
                <span>Pilih atau Ketik Wilayah Target untuk Pemilahan Data</span>
                <span className="text-[11px] font-normal text-slate-500">
                  (Otomatis terdaftar &amp; tersinkron ke Firebase)
                </span>
              </div>
              {hasRegisteredWilayah && (
                <button
                  type="button"
                  onClick={() => setIsCustomWilayah(!isCustomWilayah)}
                  className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                >
                  {isCustomWilayah ? '← Pilih dari Wilayah Terdaftar' : '+ Ketik Kabupaten/Kecamatan Baru'}
                </button>
              )}
            </div>

            {showCustomInputs ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Nama Kabupaten Target <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={isLockedKabupaten && defaultKabupaten ? defaultKabupaten : namaKabupaten}
                      disabled={isLockedKabupaten}
                      onChange={(e) => !isLockedKabupaten && handleKabupatenChange(e.target.value)}
                      placeholder="Contoh: Kabupaten Klaten"
                      className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 disabled:bg-slate-100 disabled:text-slate-600 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Nama Kecamatan Target <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={namaKecamatan}
                      onChange={(e) => handleKecamatanChange(e.target.value)}
                      placeholder="Contoh: Delanggu (atau otomatis dari Excel)"
                      className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Kabupaten Terdaftar <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      value={isLockedKabupaten && defaultKabupaten ? defaultKabupaten : namaKabupaten}
                      disabled={isLockedKabupaten}
                      onChange={(e) => handleKabupatenChange(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      {registeredKabupatens.map((kab) => (
                        <option key={kab} value={kab}>
                          {kab}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Kecamatan Terdaftar <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <select
                      value={namaKecamatan}
                      onChange={(e) => handleKecamatanChange(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                    >
                      {registeredKecamatans.map((kec) => (
                        <option key={kec} value={kec}>
                          {kec}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            <p className="text-[11px] text-slate-500 italic">
              * Data e-RDKK yang diunggah akan langsung tersimpan otomatis &amp; real-time ke Firebase Cloud. Wilayah dari Excel juga otomatis didaftarkan.
            </p>
          </div>

          {/* Upload Drop Zone */}
          <div
            onClick={() => {
              fileInputRef.current?.click();
            }}
            className="border-2 border-dashed rounded-2xl p-7 text-center transition border-slate-300 hover:border-emerald-500 cursor-pointer bg-slate-50/50 hover:bg-emerald-50/30 group"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx, .xls, .csv"
              multiple
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto mb-3">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div className="text-sm font-bold text-slate-800">
              {file ? file.name : 'Pilih satu file atau beberapa file Excel e-RDKK sekaligus'}
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Batch: setiap nama file wajib sama persis dengan nama Kecamatan terdaftar (huruf besar/kecil diabaikan), contoh Bayat.xlsx. Isi file menggunakan format e-RDKK standar.
            </p>
          </div>

          {/* Animated Loading Card while Reading / Parsing Excel or Saving Import */}
          {(isProcessing || isSavingImport) && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5 animate-fade-in">
              <div className="flex items-center justify-between text-xs font-bold text-emerald-900">
                <span className="flex items-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>
                    {isSavingImport
                      ? `Sedang Memuat & Menyimpan ${previewRecords.length.toLocaleString('id-ID')} Data ke Sistem...`
                      : parseProgress?.phase || 'Sedang membaca & memvalidasi file Excel e-RDKK...'}
                  </span>
                </span>
                {parseProgress && parseProgress.total > 0 && !isSavingImport && (
                  <span className="font-mono text-emerald-700">
                    {Math.min(100, Math.round((parseProgress.processed / parseProgress.total) * 100))}%
                  </span>
                )}
              </div>
              <div className="w-full h-2.5 bg-white rounded-full overflow-hidden border border-emerald-200">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-600 rounded-full transition-all duration-200 animate-progress-indeterminate"
                />
              </div>
            </div>
          )}

          {/* Error Message */}
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Preview success message */}
          {previewRecords.length > 0 && (
            <div className="p-4 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-3">
              {isBatchImport && <div className="rounded-lg border border-emerald-200 bg-white p-3 space-y-1"><div className="text-xs font-bold text-emerald-900">Ringkasan batch: {batchSummary.length} kecamatan tervalidasi</div>{batchSummary.map(item => <div key={item.fileName} className="flex justify-between gap-3 text-[11px] text-slate-700"><span>{item.fileName} → {item.kecamatan}</span><strong>{item.count.toLocaleString("id-ID")} data</strong></div>)}</div>}
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Berhasil Membaca {previewRecords.length} Baris Data Petani!</span>
                </div>
                <div className="text-[11px] px-2.5 py-1 rounded-md bg-emerald-200/70 text-emerald-900 font-semibold">
                  {isBatchImport ? 'Kabupaten: ' + (namaKabupaten || '-') + ' • ' + batchSummary.length + ' Kecamatan' : 'Wilayah Target: ' + (namaKabupaten || '-') + ' • ' + (namaKecamatan || '-')}
                </div>
              </div>

              {/* Sample preview table with 34-column e-RDKK mapping */}
              <div className="max-h-56 overflow-y-auto border border-emerald-200 rounded-lg bg-white shadow-xs">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 sticky top-0">
                    <tr>
                      <th className="p-2">No</th>
                      <th className="p-2">KTP (NIK)</th>
                      <th className="p-2">Nama Petani</th>
                      <th className="p-2">Nama Kelompok Tani (Poktan)</th>
                      <th className="p-2">Nama Kios Pengecer (PPTS)</th>
                      <th className="p-2">Kode Desa</th>
                      <th className="p-2">Penyuluh</th>
                      <th className="p-2">Kabupaten / Kecamatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {previewRecords.slice(0, 6).map((r, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        <td className="p-2 font-mono text-slate-400">{i + 1}</td>
                        <td className="p-2 font-mono font-bold text-emerald-800">{r.ktp}</td>
                        <td className="p-2 font-bold text-slate-800">{r.namaPetani}</td>
                        <td className="p-2 text-slate-700">{r.namaPoktan}</td>
                        <td className="p-2 text-slate-700">
                          <div className="font-semibold text-slate-800">{resolveKiosName(r.kodeKios, r.namaKios)}</div>
                          {r.kodeKios && <div className="text-[10px] text-purple-700 font-mono">Kode: {r.kodeKios}</div>}
                        </td>
                        <td className="p-2 font-mono text-slate-600">{r.kodeDesa || '-'}</td>
                        <td className="p-2 text-slate-600">{r.namaPenyuluh || '-'}</td>
                        <td className="p-2 text-slate-600">
                          <div className="text-emerald-800 font-semibold">{r.kabupaten || namaKabupaten}</div>
                          <div className="text-teal-800 text-[10px]">{r.kecamatan || namaKecamatan}</div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Replace vs Append switch */}
              <div className="pt-1 flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  id="replaceMode"
                  checked={replaceMode}
                  disabled={isBatchImport}
                  onChange={(e) => setReplaceMode(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                />
                <label htmlFor="replaceMode" className="cursor-pointer font-medium text-slate-700">
                  Gantikan seluruh data master sebelumnya (hanya tersedia untuk satu file; batch selalu menambahkan data)
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
          <div className="text-[11px] text-slate-500 hidden sm:block">
            {previewRecords.length > 0 && `${previewRecords.length.toLocaleString('id-ID')} record siap disimpan`}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition"
            >
              Batal
            </button>
            <button
              disabled={
                previewRecords.length === 0 ||
                isProcessing ||
                isSavingImport ||
                !namaKabupaten.trim() ||
                (!isBatchImport && !namaKecamatan.trim())
              }
              onClick={handleConfirmImport}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
            >
              {isSavingImport ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Sedang Memuat Data...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5" />
                  <span>Masukkan {previewRecords.length.toLocaleString('id-ID')} Data ke Sistem</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
