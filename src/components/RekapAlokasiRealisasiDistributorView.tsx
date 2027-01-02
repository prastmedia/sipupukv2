import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Store, Upload, FileDown } from 'lucide-react';
import { read, utils, writeFile } from 'xlsx';
import type { PetaniRecord } from '../types/fertilizer';
import type { TransaksiKartuTani, TransaksiIpubers } from '../types/transaksi';
import type { KiosCoverageAssignment } from '../utils/kiosCoverage';
import {
  buildMonthlyDashboard,
  buildMonthlyKioskAnnualAllocation,
  getStoredMonthlySkRows,
  SK_DINAS_FERTILIZERS,
  SK_DINAS_MONTHS,
  type AlokasiSKDinasBulanan,
  type SkMonth,
  type SkFertilizer,
  normalizeFertilizerName,
  normalizeSkMonth,
  normalizeSkMonthlyRow,
  emptyMonthlyValues,
} from '../utils/skDinasMonthly';
import { saveStoredMonthlySkRows } from '../utils/skDinasMonthly';
import { incrementPendingMariaDbPush, saveSingleDatabaseToDB } from '../utils/dbStorage';
import { formatKg } from '../utils/analytics';
import { normalizeBulan } from '../utils/transaksiStorage';
import { isSameKabupaten, isSameKecamatan } from '../utils/wilayahUtils';

interface Props {
  records: PetaniRecord[];
  kartuTaniRecords: TransaksiKartuTani[];
  ipubersRecords: TransaksiIpubers[];
  coverageAssignments: KiosCoverageAssignment[];
  initialKabupaten?: string;
  initialKecamatan?: string;
}

const MONTH_LABELS: Record<SkMonth,string> = {
  JAN:'Januari', FEB:'Februari', MAR:'Maret', APR:'April', MEI:'Mei', JUN:'Juni',
  JUL:'Juli', AUG:'Agustus', SEP:'September', OKT:'Oktober', NOP:'November', DES:'Desember',
};

const number = (value:number) => Number(value || 0).toLocaleString('id-ID',{maximumFractionDigits:3});
const clean = (value?:string) => String(value || '').trim();
type KioskPivotRow = { key:string; kecamatan:string; namaKios:string; kodeKios:string; jenisPupuk:SkFertilizer; bulan:Record<SkMonth,number> };

const normalizeImportHeader = (value: unknown) => String(value ?? '').trim().toUpperCase().replace(/[_-]+/g,' ').replace(/\\s+/g,' ');
const parseImportNumber = (value: unknown) => {
  if (typeof value === 'number') return value;
  const raw = String(value ?? '').trim();
  if (!raw) return 0;
  const normalized = raw.includes(',') && raw.includes('.')
    ? (raw.lastIndexOf(',') > raw.lastIndexOf('.') ? raw.replace(/\\./g,'').replace(',','.') : raw.replace(/,/g,''))
    : raw.includes(',') ? raw.replace(',','.') : raw;
  return Number(normalized);
};

const parseMonthlySkWorkbook = async (file: File, selectedKabupaten: string, selectedYear: number): Promise<AlokasiSKDinasBulanan[]> => {
  const workbook = read(await file.arrayBuffer(), { type:'array', cellDates:true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) throw new Error('Sheet pertama tidak ditemukan.');
  const data = utils.sheet_to_json<Record<string,unknown>>(sheet,{defval:''});
  if (!data.length) throw new Error('File Excel tidak berisi data.');
  const originalHeaders = Object.keys(data[0]);
  const headerByNormalized = new Map(originalHeaders.map(header=>[normalizeImportHeader(header),header]));
  const required = ['KABUPATEN','ID DISTRIBUTOR','DISTRIBUTOR','KODE KEC','KECAMATAN','JENIS PUPUK'];
  const missing = required.filter(header=>!headerByNormalized.has(header));
  const monthHeaders = new Map<SkMonth,string>();
  for (const header of originalHeaders) {
    const month = normalizeSkMonth(header);
    if (month) monthHeaders.set(month,header);
  }
  for (const month of SK_DINAS_MONTHS) if (!monthHeaders.has(month)) missing.push(month);
  if (missing.length) throw new Error('Header Excel belum sesuai. Kolom belum ditemukan: '+missing.join(', '));
  return data.map((raw,index)=>{
    const values = Object.fromEntries(Object.entries(raw).map(([key,value])=>[normalizeImportHeader(key),value]));
    const bulan = emptyMonthlyValues();
    for (const month of SK_DINAS_MONTHS) {
      const value = parseImportNumber(raw[monthHeaders.get(month)!]);
      if (!Number.isFinite(value) || value < 0) throw new Error(`Nilai ${month} pada baris ${index+2} tidak valid.`);
      bulan[month] = value;
    }
    const kabupaten = String(values.KABUPATEN || selectedKabupaten).trim();
    const idDistributor = String(values['ID DISTRIBUTOR'] || '').trim();
    const distributor = String(values.DISTRIBUTOR || '').trim();
    const kodeKec = String(values['KODE KEC'] || '').trim();
    const kecamatan = String(values.KECAMATAN || '').trim();
    const jenisPupuk = normalizeFertilizerName(values['JENIS PUPUK']);
    if (!kabupaten || !idDistributor || !distributor || !kecamatan || !jenisPupuk) {
      throw new Error(`Identitas kabupaten, distributor, kecamatan, atau jenis pupuk belum lengkap pada baris ${index+2}.`);
    }
    const tahun = Number(values.TAHUN) || selectedYear;
    if (values.TOTAL !== undefined && String(values.TOTAL).trim() !== '') {
      const declaredTotal = parseImportNumber(values.TOTAL);
      const calculatedTotal = SK_DINAS_MONTHS.reduce((sum,month)=>sum+bulan[month],0);
      if (!Number.isFinite(declaredTotal) || Math.abs(declaredTotal-calculatedTotal)>0.001) {
        throw new Error(`TOTAL pada baris ${index+2} tidak sama dengan penjumlahan Januari–Desember.`);
      }
    }
    const id = [tahun,kabupaten,idDistributor,kodeKec,jenisPupuk].map(value=>String(value||'').trim().toLocaleLowerCase('id-ID')).join('::');
    return normalizeSkMonthlyRow({id,kabupaten,idDistributor,distributor,kodeKec,kecamatan,jenisPupuk,tahun,bulan,total:0});
  });
};


export const RekapAlokasiRealisasiDistributorView: React.FC<Props> = ({
  records, kartuTaniRecords, ipubersRecords, coverageAssignments, initialKabupaten='', initialKecamatan='',
}) => {
  const currentYear = new Date().getFullYear();
  const [monthlyRows,setMonthlyRows] = useState<AlokasiSKDinasBulanan[]>(()=>getStoredMonthlySkRows());
  const years = useMemo(() => Array.from(new Set([
    currentYear,
    ...records.map((r) => Number((r as any).tahun)).filter((y) => y > 2000),
    ...monthlyRows.map((row) => Number(row.tahun)).filter((y) => y > 2000),
  ])).sort((a,b)=>b-a),[records,monthlyRows,currentYear]);
  const [year,setYear] = useState(() => {
    const dataYears = [
      ...records.map((record) => Number((record as any).tahun)).filter((value) => value > 2000),
      ...monthlyRows.map((row) => Number(row.tahun)).filter((value) => value > 2000),
    ];
    return dataYears.includes(currentYear) ? currentYear : (dataYears.length ? Math.max(...dataYears) : currentYear);
  });
  const [kabupaten,setKabupaten] = useState(initialKabupaten);
  const [kecamatan,setKecamatan] = useState(initialKecamatan);
  const [month,setMonth] = useState<SkMonth | 'ALL'>('ALL');
  const [fertilizer,setFertilizer] = useState<SkFertilizer | 'ALL'>('ALL');
  const [search,setSearch] = useState('');
  const [displayUnit,setDisplayUnit] = useState<'KG'|'TON'>('KG');
  const [monthlyImporting,setMonthlyImporting] = useState(false);
  const [importMessage,setImportMessage] = useState<{type:'success'|'error';text:string}|null>(null);
  const [manualMonthAdjustments,setManualMonthAdjustments] = useState<Record<string, Partial<Record<SkMonth, number>>>>({});
  const [draftMonthInputs,setDraftMonthInputs] = useState<Record<string,string>>({});
  const [kioskPage,setKioskPage] = useState(1);
  const [monthlyPivotPage,setMonthlyPivotPage] = useState(1);
  const kioskPageSize = 20;
  const monthlyPivotPageSize = 25;
  const manualStorageKey = `sipupuk_ppts_monthly_adjustments_v2_${year}_${kabupaten}_${kecamatan}`;
  useEffect(()=>{ try { const saved=JSON.parse(localStorage.getItem(manualStorageKey)||'{}'); setManualMonthAdjustments(saved&&typeof saved==='object'?saved:{}); } catch { setManualMonthAdjustments({}); } },[manualStorageKey]);

  useEffect(()=>{
    if(initialKabupaten) setKabupaten(initialKabupaten);
    if(initialKecamatan) setKecamatan(initialKecamatan);
  },[initialKabupaten,initialKecamatan]);

  useEffect(()=>{
    const refresh=(event:Event)=>{
      const detail=(event as CustomEvent<AlokasiSKDinasBulanan[]>).detail;
      setMonthlyRows(Array.isArray(detail)?detail:getStoredMonthlySkRows());
    };
    window.addEventListener('sipupuk:sk-dinas-monthly-updated',refresh);
    return ()=>window.removeEventListener('sipupuk:sk-dinas-monthly-updated',refresh);
  },[]);

  const kabupatenOptions=useMemo(()=>Array.from(new Set(records.map(r=>clean(r.kabupaten)).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'id')),[records]);
  const kecamatanOptions=useMemo(()=>Array.from(new Set(records.filter(r=>!kabupaten||isSameKabupaten(r.kabupaten,kabupaten)).map(r=>clean(r.kecamatan)).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'id')),[records,kabupaten]);

  const scopedRecords=useMemo(()=>records.filter(r=>
    (!kabupaten||isSameKabupaten(r.kabupaten,kabupaten)) &&
    (!kecamatan||isSameKecamatan(r.kecamatan,kecamatan))
  ),[records,kabupaten,kecamatan]);
  const scopedKt=useMemo(()=>kartuTaniRecords.filter(tx=>
    (!kabupaten||isSameKabupaten(tx.kabupaten,kabupaten)) &&
    (!kecamatan||isSameKecamatan(tx.kecamatan,kecamatan))
  ),[kartuTaniRecords,kabupaten,kecamatan]);
  const scopedIp=useMemo(()=>ipubersRecords.filter(tx=>
    (!kabupaten||isSameKabupaten(tx.kabupaten,kabupaten)) &&
    (!kecamatan||isSameKecamatan(tx.kecamatan,kecamatan))
  ),[ipubersRecords,kabupaten,kecamatan]);

  const dashboardRows=useMemo(()=>{
    if(!kabupaten) return [];
    return buildMonthlyDashboard({
      kabupaten,kecamatan,year,skRows:monthlyRows,
      records:scopedRecords as unknown as Array<Record<string,unknown> & {kabupaten?:string;kecamatan?:string}>,
      kartuTani:scopedKt,ipubers:scopedIp,
    });
  },[kabupaten,kecamatan,year,monthlyRows,scopedRecords,scopedKt,scopedIp]);

  const visibleRows=useMemo(()=>dashboardRows.filter(row=>
    (month==='ALL'||row.bulan===month) &&
    (fertilizer==='ALL'||row.jenisPupuk===fertilizer) &&
    (!search||[row.idDistributor,row.distributor,row.kodeKec,row.kecamatan,row.jenisPupuk].some(value=>String(value).toLowerCase().includes(search.toLowerCase())))
  ),[dashboardRows,month,fertilizer,search]);

  const monthlyPivotRows = useMemo(() => {
    type Pivot = {
      key:string; kabupaten:string; idDistributor:string; distributor:string; kodeKec:string;
      kecamatan:string; jenisPupuk:SkFertilizer; bulan:Record<SkMonth,number>;
      totalSK:number; totalErdkk:number; totalF6:number; totalSisa:number;
    };
    const grouped = new Map<string,Pivot>();
    for (const row of dashboardRows) {
      if (fertilizer !== 'ALL' && row.jenisPupuk !== fertilizer) continue;
      if (search && ![row.kabupaten,row.kodeKec,row.kecamatan,row.idDistributor,row.distributor,row.jenisPupuk,row.bulan,row.alokasiSK,row.alokasiErdkk,row.realisasiF6,row.sisa].some(value=>String(value).toLowerCase().includes(search.toLowerCase()))) continue;
      const key=[row.kabupaten,row.idDistributor,row.distributor,row.kodeKec,row.kecamatan,row.jenisPupuk].join('|').toLocaleLowerCase('id-ID');
      const current=grouped.get(key) || {
        key,kabupaten:row.kabupaten,idDistributor:row.idDistributor,distributor:row.distributor,
        kodeKec:row.kodeKec,kecamatan:row.kecamatan,jenisPupuk:row.jenisPupuk,
        bulan:Object.fromEntries(SK_DINAS_MONTHS.map(m=>[m,0])) as Record<SkMonth,number>,
        totalSK:0,totalErdkk:0,totalF6:0,totalSisa:0,
      };
      current.bulan[row.bulan]+=row.alokasiSK;
      current.totalSK+=row.alokasiSK; current.totalErdkk+=row.alokasiErdkk;
      current.totalF6+=row.realisasiF6; current.totalSisa+=row.sisa;
      grouped.set(key,current);
    }
    return Array.from(grouped.values()).sort((a,b)=>a.kecamatan.localeCompare(b.kecamatan,'id')||a.distributor.localeCompare(b.distributor,'id')||a.jenisPupuk.localeCompare(b.jenisPupuk,'id'));
  },[dashboardRows,fertilizer,search]);

  const paginatedMonthlyPivotRows = useMemo(()=>monthlyPivotRows.slice((monthlyPivotPage-1)*monthlyPivotPageSize,monthlyPivotPage*monthlyPivotPageSize),[monthlyPivotRows,monthlyPivotPage]);
  const monthlyPivotExportRows = useMemo(() => [
    ['Kabupaten', 'Kode Kecamatan', 'Kecamatan', 'ID Distributor', 'Distributor', 'Jenis Pupuk',
      ...SK_DINAS_MONTHS.map((m) => MONTH_LABELS[m]),
      ...['Total SK', 'e-RDKK', 'F6 Estimasi', 'Sisa SK'].map((label) => `${label} (${displayUnit === 'TON' ? 'Ton' : 'Kg'})`)],
    ...monthlyPivotRows.map((row) => [
      row.kabupaten, row.kodeKec, row.kecamatan, row.idDistributor, row.distributor, row.jenisPupuk,
      ...SK_DINAS_MONTHS.map((m) => displayUnit === 'TON' ? row.bulan[m] / 1000 : row.bulan[m]),
      ...[row.totalSK, row.totalErdkk, row.totalF6, row.totalSisa].map((value) => displayUnit === 'TON' ? value / 1000 : value),
    ]),
  ], [monthlyPivotRows, displayUnit]);
  const displayUnitLabel = displayUnit === 'TON' ? 'Ton' : 'Kg';
  const displayAmount = (value:number) => Number(displayUnit === 'TON' ? value / 1000 : value).toLocaleString('id-ID',{maximumFractionDigits:3});
  const exportMonthlyPivotExcel = () => {
    const filterDescription = [
      'Tahun: ' + year,
      kabupaten ? 'Kabupaten: ' + kabupaten : '',
      kecamatan ? 'Kecamatan: ' + kecamatan : '',
      fertilizer !== 'ALL' ? 'Jenis Pupuk: ' + fertilizer : 'Jenis Pupuk: Semua',
      search ? 'Pencarian: ' + search : '',
      'Satuan: ' + displayUnitLabel,
    ].filter(Boolean).join(' | ');
    const headers = ['Kabupaten','Kode Kecamatan','Kecamatan','ID Distributor','Distributor','Jenis Pupuk',
      ...SK_DINAS_MONTHS.map(m=>MONTH_LABELS[m]),
      'Total SK ('+displayUnitLabel+')','e-RDKK ('+displayUnitLabel+')','F6 Estimasi ('+displayUnitLabel+')','Sisa SK ('+displayUnitLabel+')'];
    const convert = (value:number) => displayUnit === 'TON' ? value / 1000 : value;
    const rows = monthlyPivotRows.map(row=>[
      row.kabupaten,row.kodeKec,row.kecamatan,row.idDistributor,row.distributor,row.jenisPupuk,
      ...SK_DINAS_MONTHS.map(m=>convert(row.bulan[m])),
      convert(row.totalSK),convert(row.totalErdkk),convert(row.totalF6),convert(row.totalSisa),
    ]);
    const worksheet = utils.aoa_to_sheet([['Rekapitulasi Alokasi & Realisasi Distributor per Kecamatan'],[filterDescription],[],headers,...rows]);
    worksheet['!cols'] = headers.map((header,index)=>({wch:index<6?20:17}));
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook,worksheet,'Rekapitulasi Distributor');
    writeFile(workbook,'Rekapitulasi_Distributor_'+year+'_'+displayUnit+'.xlsx');
  };

  const totals=useMemo(()=>visibleRows.reduce((acc,row)=>{
    acc.sk+=row.alokasiSK; acc.erdkk+=row.alokasiErdkk;
    acc.f6Estimated+=row.realisasiF6; return acc;
  },{sk:0,erdkk:0,f6Estimated:0}),[visibleRows]);

  const handleMonthlyImport = async (file?:File) => {
    if (!file) return;
    if (!kabupaten) { setImportMessage({type:'error',text:'Pilih Kabupaten terlebih dahulu sebelum mengimpor SK Dinas.'}); return; }
    setMonthlyImporting(true);
    setImportMessage(null);
    try {
      const incoming = await parseMonthlySkWorkbook(file,kabupaten,year);
      if (!incoming.length) throw new Error('Tidak ada baris alokasi yang dapat diimpor.');
      const map = new Map(monthlyRows.map(row=>[row.id,row]));
      for (const row of incoming) map.set(row.id,row);
      const nextRows = Array.from(map.values());
      await saveSingleDatabaseToDB({skDinasMonthly:nextRows});
      saveStoredMonthlySkRows(nextRows);
      setMonthlyRows(nextRows);
      incrementPendingMariaDbPush();
      setImportMessage({type:'success',text:`Berhasil mengimpor ${incoming.length.toLocaleString('id-ID')} baris SK Dinas bulanan untuk ${kabupaten} tahun ${year}.`});
    } catch (error) {
      setImportMessage({type:'error',text:error instanceof Error?error.message:'Gagal membaca atau menyimpan file Excel.'});
    } finally { setMonthlyImporting(false); }
  };

  const exportMonthlyTemplate = () => {
    const headers = ['KABUPATEN','ID DISTRIBUTOR','DISTRIBUTOR','KODE KEC','KECAMATAN','JENIS PUPUK',...SK_DINAS_MONTHS,'TOTAL'];
    const example = [kabupaten,'ID001','Nama Distributor','331001','Nama Kecamatan','UREA',...SK_DINAS_MONTHS.map(()=>0),0];
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook,utils.aoa_to_sheet([headers,example]),'Alokasi SK Dinas');
    writeFile(workbook,`Template_Alokasi_SK_Dinas_Bulanan_${year}.xlsx`);
  };

  const percentage = (realized:number, allocation:number) => allocation > 0 ? (realized / allocation) * 100 : 0;

  // Distributor recap is grouped across kecamatan using the distributor ID/name
  // supplied by the monthly SK breakdown; no separate distributor mapping is introduced.
  const distributorSummary=useMemo(()=>{
    const grouped=new Map<string,{idDistributor:string;distributor:string;sk:number;erdkk:number;f6:number;sisa:number}>();
    dashboardRows
      .filter(row=>(month==='ALL'||row.bulan===month)&&(fertilizer==='ALL'||row.jenisPupuk===fertilizer))
      .filter(row=>!search||[row.idDistributor,row.distributor].some(value=>String(value).toLowerCase().includes(search.toLowerCase())))
      .forEach(row=>{
        const key=[row.idDistributor.trim().toLocaleLowerCase('id-ID'),row.distributor.trim().toLocaleLowerCase('id-ID')].join('|');
        const current=grouped.get(key)||{idDistributor:row.idDistributor,distributor:row.distributor,sk:0,erdkk:0,f6:0,sisa:0};
        current.sk+=row.alokasiSK;
        current.erdkk+=row.alokasiErdkk;
        current.f6+=row.realisasiF6;
        current.sisa+=row.sisa;
        grouped.set(key,current);
      });
    return Array.from(grouped.values()).sort((a,b)=>a.distributor.localeCompare(b.distributor,'id'));
  },[dashboardRows,month,fertilizer,search]);

  const actualDistrictF6=useMemo(()=>{
    const months=month==='ALL'?SK_DINAS_MONTHS:[month];
    const fertilizers=fertilizer==='ALL'?SK_DINAS_FERTILIZERS:[fertilizer];
    const source=[...scopedKt.map(tx=>({tx,source:'kartu_tani' as const})),...scopedIp.map(tx=>({tx,source:'ipubers' as const}))];
    const valid=source.filter(({tx,source})=>{
      const status=String(tx.status||'').trim().toLowerCase();
      return source==='kartu_tani'?status==='berhasil':status==='tersalurkan'||status==='berhasil';
    });
    return valid.reduce((sum,{tx})=>{
      const normalizedMonth=normalizeBulan(tx.bulan, tx.tglTebus).toLowerCase();
      const monthMatch=months.some(m=>normalizedMonth===MONTH_LABELS[m].toLowerCase());
      if(!monthMatch&&month!=='ALL') return sum;
      let amount=0;
      for(const key of fertilizers){
        const field:Record<SkFertilizer,keyof TransaksiKartuTani>={
          UREA:'urea',NPK:'npk',ZA:'za',SP36:'sp36',ORGANIK:'organik','ORGANIK CAIR':'organikCair','NPK FORMULA':'npkFormula',
        };
        amount+=Number(tx[field[key]]||0);
      }
      return sum+amount;
    },0);
  },[scopedKt,scopedIp,month,fertilizer]);

  const kioskRows=useMemo(()=>{
    const allRows:Array<{ distributor:string;idDistributor:string;kecamatan:string;jenisPupuk:SkFertilizer;bulan:SkMonth;kodeKios:string;namaKios:string;allocation:number }>=[];
    // Build grouped scopes in one pass to avoid repeatedly scanning all dashboard and farmer rows.
    const scopeRowsByKey=new Map<string,typeof dashboardRows>();
    for(const row of dashboardRows){
      if(fertilizer!=='ALL'&&row.jenisPupuk!==fertilizer) continue;
      const key=[row.kabupaten,row.kecamatan,row.jenisPupuk].join('|');
      const rows=scopeRowsByKey.get(key);
      if(rows) rows.push(row); else scopeRowsByKey.set(key,[row]);
    }
    const recordsByScope=new Map<string,PetaniRecord[]>();
    for(const record of scopedRecords){
      const key=[clean(record.kabupaten).toLocaleLowerCase('id-ID'),clean(record.kecamatan).toLocaleLowerCase('id-ID')].join('|');
      const rows=recordsByScope.get(key);
      if(rows) rows.push(record); else recordsByScope.set(key,[record]);
    }
    for(const [scopeKey,scopeRows] of scopeRowsByKey){
      const [kab,kec,pupuk]=scopeKey.split('|');
      const districtMonthlyAllocations=Object.fromEntries(SK_DINAS_MONTHS.map(monthKey=>[
        monthKey,scopeRows.reduce((sum,row)=>sum+(row.bulan===monthKey?row.alokasiSK:0),0),
      ])) as Record<SkMonth,number>;
      const districtRecordsForKec=recordsByScope.get([clean(kab).toLocaleLowerCase('id-ID'),clean(kec).toLocaleLowerCase('id-ID')].join('|'))||[];
      const distributed=buildMonthlyKioskAnnualAllocation({
        districtMonthlyAllocations,
        records:districtRecordsForKec as unknown as Array<Record<string,unknown>&{kabupaten?:string;kecamatan?:string;kodeDesa?:string;namaPoktan?:string;kodeKios?:string;namaKios?:string}>,
        coverageAssignments,
        fertilizer:pupuk as SkFertilizer,
      });
      for(const kiosk of distributed) for(const monthKey of SK_DINAS_MONTHS) allRows.push({
        distributor:'Total Kecamatan',idDistributor:'—',kecamatan:kec,jenisPupuk:pupuk as SkFertilizer,
        bulan:monthKey,kodeKios:kiosk.kodeKios,namaKios:kiosk.namaKios,allocation:kiosk.bulan[monthKey],
      });
    }
    return allRows;
  },[dashboardRows,fertilizer,scopedRecords,coverageAssignments]);

  useEffect(()=>{ setKioskPage(1); setMonthlyPivotPage(1); },[year,kabupaten,kecamatan,fertilizer,search]);

  const kioskPivotRows=useMemo<KioskPivotRow[]>(()=>{
    const grouped=new Map<string,KioskPivotRow>();
    for(const row of kioskRows){
      const key=[row.kecamatan,row.kodeKios || row.namaKios,row.jenisPupuk].join('|').toLocaleLowerCase('id-ID');
      const current=grouped.get(key) || {key,kecamatan:row.kecamatan,namaKios:row.namaKios,kodeKios:row.kodeKios,jenisPupuk:row.jenisPupuk,bulan:Object.fromEntries(SK_DINAS_MONTHS.map(m=>[m,0])) as Record<SkMonth,number>};
      current.bulan[row.bulan]+=row.allocation; grouped.set(key,current);
    }
    return Array.from(grouped.values()).map(row=>{
      const adjustment=manualMonthAdjustments[row.key] || {}; const adjusted={...row,bulan:{...row.bulan}}; let compensation=0;
      for(const m of SK_DINAS_MONTHS.slice(0,11)){ const delta=Math.round(Number(adjustment[m]||0)); adjusted.bulan[m]=Math.max(0,adjusted.bulan[m]+delta); compensation+=delta; }
      adjusted.bulan.DES=adjusted.bulan.DES-compensation; return adjusted;
    });
  },[kioskRows,manualMonthAdjustments]);

  const paginatedKioskPivotRows = useMemo(()=>kioskPivotRows.slice((kioskPage-1)*kioskPageSize,kioskPage*kioskPageSize),[kioskPivotRows,kioskPage]);

  const updatePptsMonth=(row:KioskPivotRow,monthKey:SkMonth,rawValue:string)=>{
    if(monthKey==='DES') return; const nextValue=Number(rawValue); if(!Number.isFinite(nextValue)||nextValue<0) return;
    const currentRow=kioskPivotRows.find(item=>item.key===row.key); if(!currentRow) return;
    if(!Number.isInteger(nextValue)){ alert('Alokasi Januari–November harus berupa bilangan bulat tanpa desimal.'); return; }
    const delta=nextValue-currentRow.bulan[monthKey];
    // Tolak perubahan jika kompensasi membuat alokasi Desember negatif; nilai dan penyimpanan tetap seperti sebelumnya.
    if(currentRow.bulan.DES-delta < -0.000001){ alert('Alokasi melebihi batas. Perubahan tidak dapat disimpan karena alokasi Desember tidak mencukupi untuk menutup selisih.'); return; }
    const previous=manualMonthAdjustments[row.key]||{};
    const next={...manualMonthAdjustments,[row.key]:{...previous,[monthKey]:Number(previous[monthKey]||0)+delta}};
    setManualMonthAdjustments(next); try { localStorage.setItem(manualStorageKey,JSON.stringify(next)); } catch { alert('Perubahan belum dapat disimpan pada penyimpanan browser.'); }
  };

  const pptsExportRows=useMemo(()=>[
    ['Nama Kecamatan','Nama PPTS','Kode PPTS','Jenis Pupuk','Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember','Total Alokasi'],
    ...kioskPivotRows.map(row=>[row.kecamatan,row.namaKios,row.kodeKios,row.jenisPupuk,...SK_DINAS_MONTHS.map(m=>Number(row.bulan[m].toFixed(3))),Number(SK_DINAS_MONTHS.reduce((sum,m)=>sum+row.bulan[m],0).toFixed(3))]),
  ],[kioskPivotRows]);

  const skTotalsForKioskRows = useMemo(() => dashboardRows.filter(row => fertilizer==='ALL'||row.jenisPupuk===fertilizer).reduce((sum,row)=>sum+row.alokasiSK,0),[dashboardRows,fertilizer]);

  return (
    <div className="sipupuk-module space-y-5 p-4 md:p-6">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sky-700"><BarChart3 className="h-5 w-5"/><h2 className="text-xl font-black text-slate-900">Rekapitulasi Alokasi & Realisasi Salur F6 Distributor</h2></div>
          <p className="mt-1 text-sm text-slate-500">Monitoring per distributor dan kecamatan, bersumber dari breakdown SK Dinas bulanan, e-RDKK, dan transaksi Kartu Tani/i-Pubers.</p>
        </div>
        <div className="text-xs text-slate-500">Tahun data: <b>{year}</b> · Realisasi per distributor adalah estimasi proporsional berdasarkan porsi SK kecamatan.</div>
      </div>

      <section className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-2 xl:grid-cols-5">
        <label className="text-xs font-bold text-slate-600">Tahun
          <select value={year} onChange={e=>setYear(Number(e.target.value))} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">{years.map(y=><option key={y} value={y}>{y}</option>)}</select>
        </label>
        <label className="text-xs font-bold text-slate-600">Kabupaten
          <select value={kabupaten} onChange={e=>{setKabupaten(e.target.value);setKecamatan('');}} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Pilih Kabupaten</option>{kabupatenOptions.map(x=><option key={x}>{x}</option>)}</select>
        </label>
        <label className="text-xs font-bold text-slate-600">Kecamatan
          <select value={kecamatan} onChange={e=>setKecamatan(e.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">Semua Kecamatan</option>{kecamatanOptions.map(x=><option key={x}>{x}</option>)}</select>
        </label>
        <label className="text-xs font-bold text-slate-600">Bulan
          <select value={month} onChange={e=>setMonth(e.target.value as SkMonth|'ALL')} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="ALL">Semua Bulan</option>{SK_DINAS_MONTHS.map(m=><option key={m} value={m}>{MONTH_LABELS[m]}</option>)}</select>
        </label>
        <label className="text-xs font-bold text-slate-600">Jenis Pupuk
          <select value={fertilizer} onChange={e=>setFertilizer(e.target.value as SkFertilizer|'ALL')} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><option value="ALL">Semua Jenis</option>{SK_DINAS_FERTILIZERS.map(x=><option key={x}>{x}</option>)}</select>
        </label>
      </section>

      <section className="flex flex-col gap-3 rounded-xl border border-sky-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-black text-slate-900">Import SK Dinas Bulanan per Kecamatan</h3>
          <p className="mt-1 text-xs text-slate-500">Impor rincian distributor, kecamatan, jenis pupuk, dan alokasi Januari–Desember. Data yang memiliki kunci sama akan diperbarui; data lainnya tetap dipertahankan.</p>
          {importMessage && <p role="status" className={`mt-2 text-xs font-semibold ${importMessage.type==='success'?'text-emerald-700':'text-rose-700'}`}>{importMessage.text}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" onClick={exportMonthlyTemplate} disabled={!kabupaten||monthlyImporting} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-50"><FileDown className="h-4 w-4"/>Unduh Template</button>
          <label className={`inline-flex cursor-pointer items-center gap-2 rounded-lg bg-sky-700 px-3 py-2 text-xs font-bold text-white ${monthlyImporting||!kabupaten?'pointer-events-none opacity-50':''}`}>
            <Upload className="h-4 w-4"/>{monthlyImporting?'Mengimpor...':'Import Excel'}
            <input type="file" accept=".xlsx,.xls" className="hidden" disabled={monthlyImporting||!kabupaten} onChange={event=>{void handleMonthlyImport(event.target.files?.[0]);event.currentTarget.value='';}}/>
          </label>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Total Alokasi SK Dinas</div><div className="mt-1 text-2xl font-black tabular-nums text-slate-900">{formatKg(totals.sk)} Kg</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Total Alokasi e-RDKK (estimasi bulanan)</div><div className="mt-1 text-2xl font-black tabular-nums text-slate-900">{formatKg(totals.erdkk)} Kg</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Realisasi F6 Aktual Kecamatan</div><div className="mt-1 text-2xl font-black tabular-nums text-slate-900">{formatKg(actualDistrictF6)} Kg</div></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="text-xs text-slate-500">Realisasi F6 Estimasi Distributor</div><div className="mt-1 text-2xl font-black tabular-nums text-slate-900">{formatKg(totals.f6Estimated)} Kg</div></div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div>
          <h3 className="font-black text-slate-900">Rekapitulasi Alokasi per Distributor</h3>
          <p className="mt-1 text-xs text-slate-500">Penjumlahan langsung breakdown SK Dinas seluruh kecamatan sesuai ID dan nama distributor pada filter bulan dan jenis pupuk.</p>
        </div>
        <div className="overflow-auto rounded-lg border border-slate-200">
          <table className="min-w-[900px] w-full text-xs">
            <thead className="bg-slate-800 text-white"><tr>{['ID DISTRIBUTOR','NAMA DISTRIBUTOR','ALOKASI SK (Kg)','ALOKASI e-RDKK (Kg)','REALISASI F6 EST. (Kg)','SISA SK (Kg)','% REALISASI SK','% REALISASI e-RDKK'].map(h=><th key={h} className="whitespace-nowrap px-2 py-3 text-left">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {distributorSummary.map(row=><tr key={row.idDistributor+'|'+row.distributor}>
                <td className="px-2 py-2 font-mono">{row.idDistributor}</td><td className="px-2 py-2 font-semibold">{row.distributor}</td>
                <td className="px-2 py-2 text-right tabular-nums">{number(row.sk)}</td><td className="px-2 py-2 text-right tabular-nums">{number(row.erdkk)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{number(row.f6)}</td><td className="px-2 py-2 text-right tabular-nums">{number(row.sisa)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{number(percentage(row.f6,row.sk))}%</td><td className="px-2 py-2 text-right tabular-nums">{number(percentage(row.f6,row.erdkk))}%</td>
              </tr>)}
              {!distributorSummary.length&&<tr><td colSpan={8} className="px-4 py-8 text-center text-slate-500">Tidak ada data distributor untuk filter ini.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
          <div><h3 className="font-black text-slate-900">Monitoring Distributor per Kecamatan</h3><p className="text-xs text-slate-500 mt-1">Alokasi SK Dinas ditampilkan per bulan dari kiri ke kanan. Total e-RDKK, realisasi F6 estimasi, dan sisa tetap ditampilkan per distributor, kecamatan, dan jenis pupuk.</p></div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <input value={search} onChange={e=>{setSearch(e.target.value);setMonthlyPivotPage(1);}} placeholder="Cari seluruh kolom tabel..." className="min-w-[190px] rounded-lg border border-slate-300 px-3 py-2 text-xs"/>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5" aria-label="Satuan tampilan tabel">
              <button type="button" onClick={()=>setDisplayUnit('KG')} className={displayUnit==='KG'?'rounded-md bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white':'rounded-md px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100'}>Kg</button>
              <button type="button" onClick={()=>setDisplayUnit('TON')} className={displayUnit==='TON'?'rounded-md bg-sky-700 px-2.5 py-1.5 text-[11px] font-bold text-white':'rounded-md px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100'}>Ton</button>
            </div>
            <button type="button" onClick={exportMonthlyPivotExcel} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800"><FileDown className="h-3.5 w-3.5"/>Export Excel</button>
          </div>
        </div>
        <div className="overflow-auto rounded-lg border border-slate-200">
          <table data-export-title="Monitoring Distributor per Kecamatan" data-export-filter={`Tahun: ${year} | Kabupaten: ${kabupaten || "Semua"} | Kecamatan: ${kecamatan || "Semua"} | Jenis Pupuk: ${fertilizer === "ALL" ? "Semua" : fertilizer} | Pencarian: ${search || "Semua"} | Satuan: ${displayUnitLabel}`} data-export-rows={JSON.stringify(monthlyPivotExportRows)} className="min-w-[1650px] w-full text-xs">
            <thead className="sticky top-0 bg-slate-800 text-white"><tr>{['KABUPATEN','KODE KEC','KECAMATAN','ID DISTRIBUTOR','DISTRIBUTOR','JENIS PUPUK',...SK_DINAS_MONTHS.map(m=>MONTH_LABELS[m].toUpperCase()),'TOTAL SK ('+displayUnitLabel+')','e-RDKK ('+displayUnitLabel+')','F6 EST. ('+displayUnitLabel+')','SISA SK ('+displayUnitLabel+')'].map(h=><th key={h} className="whitespace-nowrap px-2 py-3 text-right first:text-left">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedMonthlyPivotRows.map(row=><tr key={row.key} className="hover:bg-slate-50">
                <td className="px-2 py-2">{row.kabupaten}</td><td className="px-2 py-2 font-mono">{row.kodeKec}</td><td className="px-2 py-2">{row.kecamatan}</td><td className="px-2 py-2 font-mono">{row.idDistributor}</td><td className="px-2 py-2 font-semibold">{row.distributor}</td><td className="px-2 py-2 font-bold">{row.jenisPupuk}</td>
                {SK_DINAS_MONTHS.map(m=><td key={m} className="px-2 py-2 text-right tabular-nums">{displayAmount(row.bulan[m])}</td>)}
                <td className="px-2 py-2 text-right font-black tabular-nums">{displayAmount(row.totalSK)}</td><td className="px-2 py-2 text-right tabular-nums">{displayAmount(row.totalErdkk)}</td><td className="px-2 py-2 text-right tabular-nums">{displayAmount(row.totalF6)}</td><td className="px-2 py-2 text-right tabular-nums">{displayAmount(row.totalSisa)}</td>
              </tr>)}
              {!monthlyPivotRows.length&&<tr><td colSpan={22} className="px-4 py-10 text-center text-slate-500">{kabupaten?'Belum ada data SK Dinas bulanan pada filter ini.':'Pilih Kabupaten untuk menampilkan dashboard.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>{monthlyPivotRows.length.toLocaleString('id-ID')} baris · Menampilkan {monthlyPivotRows.length?((monthlyPivotPage-1)*monthlyPivotPageSize+1).toLocaleString('id-ID'):0}–{Math.min(monthlyPivotPage*monthlyPivotPageSize,monthlyPivotRows.length).toLocaleString('id-ID')}</span>
          <div className="flex items-center gap-2"><button type="button" disabled={monthlyPivotPage<=1} onClick={()=>setMonthlyPivotPage(p=>Math.max(1,p-1))} className="rounded border px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span>{monthlyPivotPage}/{Math.max(1,Math.ceil(monthlyPivotRows.length/monthlyPivotPageSize))}</span><button type="button" disabled={monthlyPivotPage>=Math.ceil(monthlyPivotRows.length/monthlyPivotPageSize)} onClick={()=>setMonthlyPivotPage(p=>p+1)} className="rounded border px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3" data-export-title="Alokasi PPTS per Bulan">
        <div className="flex items-center gap-2"><Store className="h-4 w-4 text-sky-700"/><div><h3 className="font-black text-slate-900">Alokasi PPTS per Bulan</h3><p className="text-xs text-slate-500">Alokasi mengikuti master cakupan PPTS aktif dan bobot e-RDKK. Edit Januari–November; selisih dikompensasikan pada Desember. Jika Desember menjadi minus, perubahan ditolak dan tidak disimpan.</p></div></div>
        <div className="overflow-auto rounded-lg border border-slate-200">
          <table data-export-title="Alokasi PPTS per Bulan" data-export-filter={`Tahun: ${year} | Kabupaten: ${kabupaten || "Semua"} | Kecamatan: ${kecamatan || "Semua"}`} data-export-rows={JSON.stringify(pptsExportRows)} className="min-w-[1450px] w-full text-xs">
            <thead className="sticky top-0 bg-slate-100 text-slate-700"><tr>{['Nama Kecamatan','Nama PPTS','Kode PPTS','Jenis Pupuk','Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember','Total Alokasi'].map(h=><th key={h} className="whitespace-nowrap px-2 py-2 text-right first:text-left">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {paginatedKioskPivotRows.map(row=>{ const total=SK_DINAS_MONTHS.reduce((sum,m)=>sum+row.bulan[m],0); return <tr key={row.key} className="hover:bg-slate-50">
                <td className="px-2 py-2">{row.kecamatan}</td><td className="px-2 py-2 font-semibold">{row.namaKios}</td><td className="px-2 py-2 font-mono">{row.kodeKios}</td><td className="px-2 py-2 font-bold">{row.jenisPupuk}</td>
                {SK_DINAS_MONTHS.map(monthKey=><td key={monthKey} className="px-1 py-1 text-right tabular-nums">{monthKey==='DES'?<span className="inline-block min-w-[76px] px-2 py-1 font-bold text-slate-700" title="Nilai Desember menyesuaikan perubahan bulan lain; tidak boleh negatif">{number(row.bulan[monthKey])}</span>:<input aria-label={`Alokasi ${MONTH_LABELS[monthKey]} ${row.namaKios} ${row.jenisPupuk}`} type="number" min="0" step="1" value={draftMonthInputs[row.key+'|'+monthKey] ?? String(Math.round(row.bulan[monthKey]))} onChange={event=>setDraftMonthInputs(previous=>({...previous,[row.key+'|'+monthKey]:event.target.value}))} onBlur={event=>{updatePptsMonth(row,monthKey,event.currentTarget.value);setDraftMonthInputs(previous=>{const next={...previous};delete next[row.key+'|'+monthKey];return next;});}} className="w-[82px] rounded border border-slate-300 bg-white px-1.5 py-1 text-right tabular-nums focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"/>}</td>)}
                <td className="px-2 py-2 text-right font-black tabular-nums">{number(total)}</td></tr>; })}
              {!kioskPivotRows.length&&<tr><td colSpan={17} className="px-4 py-8 text-center text-slate-500">Tidak ada alokasi PPTS untuk filter ini.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>{kioskPivotRows.length.toLocaleString('id-ID')} baris PPTS · Menampilkan {kioskPivotRows.length?((kioskPage-1)*kioskPageSize+1).toLocaleString('id-ID'):0}–{Math.min(kioskPage*kioskPageSize,kioskPivotRows.length).toLocaleString('id-ID')}</span>
          <div className="flex items-center gap-2"><button type="button" disabled={kioskPage<=1} onClick={()=>setKioskPage(p=>Math.max(1,p-1))} className="rounded border px-3 py-1.5 disabled:opacity-40">Sebelumnya</button><span>{kioskPage}/{Math.max(1,Math.ceil(kioskPivotRows.length/kioskPageSize))}</span><button type="button" disabled={kioskPage>=Math.ceil(kioskPivotRows.length/kioskPageSize)} onClick={()=>setKioskPage(p=>p+1)} className="rounded border px-3 py-1.5 disabled:opacity-40">Berikutnya</button></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="text-slate-500">Total alokasi PPTS setelah penyesuaian</span><b className="tabular-nums">{formatKg(kioskPivotRows.reduce((sum,row)=>sum+SK_DINAS_MONTHS.reduce((rowSum,m)=>rowSum+row.bulan[m],0),0))} Kg</b><span className="text-slate-500">Master SK kecamatan: {formatKg(skTotalsForKioskRows)} Kg</span><span className={Math.abs(kioskPivotRows.reduce((sum,row)=>sum+SK_DINAS_MONTHS.reduce((rowSum,m)=>rowSum+row.bulan[m],0),0)-skTotalsForKioskRows)<0.001?'font-bold text-emerald-700':'font-bold text-amber-700'}>{Math.abs(kioskPivotRows.reduce((sum,row)=>sum+SK_DINAS_MONTHS.reduce((rowSum,m)=>rowSum+row.bulan[m],0),0)-skTotalsForKioskRows)<0.001?'Rekonsiliasi sesuai':'Periksa selisih dengan master SK'}</span></div>
      </section>
    </div>
  );
};
