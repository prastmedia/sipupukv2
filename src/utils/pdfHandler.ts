import { FarmerAggregated, PetaniRecord } from '../types/fertilizer';
import { WilayahSummary } from './analytics';

export function exportHtmlReportToPDF(
  title: string,
  subtitle: string,
  htmlTableContent: string,
  summaryCardsHtml = '',
  filterInfo = ''
) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Pop-up terblokir oleh browser. Harap izinkan pop-up untuk mengunduh PDF.');
    return;
  }

  const effectiveFilter = filterInfo || subtitle || 'Semua Data / Global';

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="id">
    <head>
      <meta charset="UTF-8">
      <title>${title} - SI-PUPUK</title>
      <style>
        body {
          font-family: 'Plus Jakarta Sans', Arial, sans-serif;
          color: #1e293b;
          margin: 0;
          padding: 20px;
          background: #ffffff;
          font-size: 11px;
        }
        .header {
          text-align: center;
          margin-bottom: 15px;
          border-bottom: 2px solid #059669;
          padding-bottom: 10px;
        }
        .header h1 {
          font-size: 18px;
          font-weight: 800;
          color: #065f46;
          margin: 0 0 5px 0;
        }
        .header p {
          font-size: 11px;
          color: #475569;
          font-weight: 600;
          margin: 0;
        }
        .meta {
          margin-bottom: 15px;
          font-size: 10px;
          color: #475569;
          display: flex;
          justify-content: space-between;
          background: #f8fafc;
          padding: 8px 12px;
          border-radius: 6px;
          border: 1px solid #e2e8f0;
        }
        .summary-cards {
          display: flex;
          gap: 10px;
          margin-bottom: 15px;
          flex-wrap: wrap;
        }
        .card {
          flex: 1;
          min-width: 120px;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 8px 12px;
        }
        .card .label {
          font-size: 9px;
          color: #64748b;
          font-weight: 700;
          text-transform: uppercase;
        }
        .card .value {
          font-size: 14px;
          font-weight: 800;
          color: #0f172a;
          margin-top: 2px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 10px;
          font-size: 10px;
        }
        th, td {
          border: 1px solid #cbd5e1;
          padding: 6px 8px;
          text-align: left;
        }
        th {
          background-color: #065f46;
          color: #ffffff;
          font-weight: 700;
        }
        tr:nth-child(even) {
          background-color: #f8fafc;
        }
        tfoot tr {
          background-color: #ecfdf5;
          font-weight: bold;
        }
        .footer-brand {
          margin-top: 25px;
          padding-top: 12px;
          border-top: 2px solid #059669;
          text-align: center;
          font-size: 11px;
          font-weight: 700;
          color: #047857;
        }
        .footer-brand a {
          color: #0284c7;
          text-decoration: underline;
        }
        @media print {
          body { padding: 0; }
          button { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <h1>SI-PUPUK: ${title}</h1>
        <p>Judul Filter: ${effectiveFilter}</p>
      </div>
      <div class="meta">
        <div><strong>Waktu Cetak:</strong> ${new Date().toLocaleString('id-ID')}</div>
        <div><strong>Sistem:</strong> SI-PUPUK Management e-RDKK</div>
      </div>
      ${summaryCardsHtml}
      ${htmlTableContent}
      <div class="footer-brand">
        powered by si-pupuk <a href="https://sipupukv2.vercel.app" target="_blank">https://sipupukv2.vercel.app</a> inovasi PUD Klaten by Prast'15_AR
      </div>
      <script>
        window.onload = function() {
          window.print();
        };
      </script>
    </body>
    </html>
  `;

  printWindow.document.write(htmlContent);
  printWindow.document.close();
}
