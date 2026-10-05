export interface TransaksiKartuTani {
  id: string;
  kabupaten: string;
  kecamatan: string;
  kodeKios: string;
  namaKios: string;
  desa?: string;
  kodeDesa?: string;
  poktan?: string;
  nik: string;
  namaPetani: string;
  bulan?: string; // Bulan penyaluran / penebusan pupuk
  urea: number;
  npk: number;
  sp36: number;
  za: number;
  npkFormula: number;
  organik: number;
  organikCair: number;
  tglTebus: string; // Format YYYY-MM-DD
  tglInput: string; // Format YYYY-MM-DD
  status: 'Berhasil' | 'Menunggu' | 'Dibatalkan' | string;
}

export interface TransaksiIpubers {
  id: string;
  kabupaten: string;
  kecamatan: string;
  noTransaksi: string;
  kodeKios: string;
  namaKios: string;
  desa?: string;
  kodeDesa?: string;
  poktan: string;
  nik: string;
  namaPetani: string;
  komoditas: string;
  bulan?: string; // Bulan penyaluran / penebusan pupuk
  urea: number;
  npk: number;
  sp36: number;
  za: number;
  npkFormula: number;
  organik: number;
  organikCair: number;
  tglTebus: string; // Format YYYY-MM-DD
  tglInput: string; // Format YYYY-MM-DD
  status: 'Tersalurkan' | 'Menunggu' | 'Diverifikasi' | 'Dibatalkan' | string;
}

export type TransaksiSubTab = 'kartu_tani' | 'ipubers';
