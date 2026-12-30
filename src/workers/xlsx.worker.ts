import * as XLSX from 'xlsx';

type WorkerRequest = { buffer: ArrayBuffer };
type WorkerResponse = { rows?: any[][]; error?: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage: (message: WorkerResponse) => void;
};

workerScope.onmessage = (event) => {
  try {
    const workbook = XLSX.read(event.data.buffer, {
      type: 'array',
      dense: true,
      cellFormula: false,
      cellHTML: false,
      cellStyles: false,
    });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new Error('File Excel tidak memiliki lembar kerja.');
    const worksheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' }) as any[][];
    workerScope.postMessage({ rows });
  } catch (error) {
    workerScope.postMessage({
      error: error instanceof Error ? error.message : 'Gagal membaca file Excel.',
    });
  }
};
