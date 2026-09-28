import { FarmerAggregated, PetaniRecord } from '../types/fertilizer';
import { WilayahSummary } from './analytics';

export function exportHtmlReportToPDF(title: string, subtitle: string, htmlTableContent: string, summaryCardsHtml = '') {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Pop-up terblokir oleh browser. Harap izinkan pop-up untuk mengunduh PDF.');
    return;
  }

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
          margin-bottom: 20px;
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
          color: #64748b;
          margin: 0;
        }
        .meta {
          margin-bottom: 15px;
          font-size: 10px;
          color: #475569;
          display: flex;
          justify-content: space-between;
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
        .footer {
          margin-top: 25px;
          text-align: right;
          font-size: 9px;
          color: #94a3b8;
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
        <p>${subtitle}</p>
      </div>
      <div class="meta">
        <div><strong>Waktu Cetak:</strong> ${new Date().toLocaleString('id-ID')}</div>
        <div><strong>Sistem:</strong> Manajemen Pupuk Bersubsidi & e-RDKK</div>
      </div>
      ${summaryCardsHtml}
      ${htmlTableContent}
      <div class="footer">
        Dicetak otomatis dari Sistem SI-PUPUK &bull; Halaman Resmi Laporan &bull; ${new Date().getFullYear()}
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
