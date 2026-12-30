/**
 * Read and decode the first worksheet away from the UI thread.
 * Row mapping/validation remains in the existing domain parsers so business rules stay unchanged.
 */
export async function readExcelRowsInWorker(file: File): Promise<any[][]> {
  const buffer = await file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/xlsx.worker.ts', import.meta.url), {
      type: 'module',
    });
    const cleanup = () => worker.terminate();
    worker.onmessage = (event: MessageEvent<{ rows?: any[][]; error?: string }>) => {
      cleanup();
      if (event.data?.error) {
        reject(new Error(event.data.error));
        return;
      }
      resolve(Array.isArray(event.data?.rows) ? event.data.rows : []);
    };
    worker.onerror = (event) => {
      cleanup();
      reject(new Error(event.message || 'Worker pembaca Excel gagal dijalankan.'));
    };
    worker.postMessage({ buffer }, [buffer]);
  });
}
