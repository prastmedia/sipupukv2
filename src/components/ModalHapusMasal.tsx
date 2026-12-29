import React from 'react';
import { X, Trash2, AlertTriangle } from 'lucide-react';
import { TransaksiSubTab } from '../types/transaksi';

interface ModalHapusMasalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  type: TransaksiSubTab;
  deleteCount: number;
  description: string;
}

export const ModalHapusMasal: React.FC<ModalHapusMasalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  type,
  deleteCount,
  description,
}) => {
  if (!isOpen) return null;

  const isKartuTani = type === 'kartu_tani';

  return (
    <div className="sipupuk-modal-shell fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
      <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-red-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-red-600 to-rose-700 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-white/20 text-white">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Konfirmasi Hapus Masal</h3>
              <p className="text-xs text-red-100">
                Modul {isKartuTani ? 'Transaksi Kartu Tani' : 'Transaksi i-Pubers'}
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

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="p-4 bg-red-50 rounded-xl border border-red-200 text-red-900 text-xs space-y-2">
            <div className="font-bold flex items-center gap-1.5 text-sm text-red-800">
              <Trash2 className="w-4 h-4 text-red-600" />
              <span>
                Hapus Permanen {deleteCount.toLocaleString('id-ID')} Data Transaksi?
              </span>
            </div>
            <p className="text-red-700 leading-relaxed">{description}</p>
            <p className="text-[11px] text-red-600 font-semibold italic">
              * Perhatian: Data yang telah dihapus tidak dapat dipulihkan kembali.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="px-5 py-2.5 bg-red-600 hover:bg-red-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shadow-md shadow-red-950/20 transition cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Ya, Hapus {deleteCount} Data</span>
          </button>
        </div>
      </div>
    </div>
  );
};
