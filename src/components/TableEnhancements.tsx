import { useEffect } from 'react';
import * as XLSX from 'xlsx';

const hiddenColumnsByTable = new WeakMap<HTMLTableElement, Set<number>>();

function buildGrid(table: HTMLTableElement) {
  const rows = Array.from(table.rows);
  const grid: Array<Array<HTMLTableCellElement | undefined>> = [];
  rows.forEach((row, rowIndex) => {
    grid[rowIndex] ||= [];
    let column = 0;
    Array.from(row.cells).forEach((cell) => {
      while (grid[rowIndex][column]) column += 1;
      const start = column;
      const span = Math.max(1, cell.colSpan || 1);
      const rowSpan = Math.max(1, cell.rowSpan || 1);
      for (let r = rowIndex; r < Math.min(rows.length, rowIndex + rowSpan); r += 1) {
        grid[r] ||= [];
        for (let c = start; c < start + span; c += 1) grid[r][c] = cell;
      }
      column += span;
    });
  });
  return { rows, grid, columnCount: Math.max(0, ...grid.map((row) => row.length)) };
}

function getCellAt(grid: Array<Array<HTMLTableCellElement | undefined>>, rowIndex: number, column: number) {
  return grid[rowIndex]?.[column];
}

function getHeaderColumns(table: HTMLTableElement) {
  const headerRows = Array.from(table.tHead?.rows || []);
  if (!headerRows.length) return [];
  const { grid } = buildGrid(table);
  const allRows = Array.from(table.rows);
  const lastHeaderRowIndex = allRows.indexOf(headerRows[headerRows.length - 1]);
  const result: Array<{ index: number; cell: HTMLTableCellElement }> = [];
  const seen = new Set<number>();
  for (let column = 0; column < (grid[lastHeaderRowIndex]?.length || 0); column += 1) {
    const cell = getCellAt(grid, lastHeaderRowIndex, column);
    if (!cell || seen.has(column)) continue;
    const range = Array.from({ length: Math.max(1, cell.colSpan) }, (_, offset) => column + offset);
    range.forEach((index) => seen.add(index));
    if (cell.colSpan === 1) result.push({ index: column, cell });
  }
  return result;
}

function cellText(cell: HTMLTableCellElement | undefined) {
  return (cell?.innerText || cell?.textContent || '').replace(/\s+/g, ' ').trim();
}

function applyHiddenColumns(table: HTMLTableElement, hidden: Set<number>) {
  Array.from(table.rows).forEach((row) => Array.from(row.cells).forEach((cell) => {
    if (cell.dataset.originalColspan) cell.colSpan = Math.max(1, Number(cell.dataset.originalColspan) || 1);
  }));
  const { rows, grid } = buildGrid(table);
  rows.forEach((row, rowIndex) => {
    const cells = Array.from(row.cells);
    cells.forEach((cell) => {
      const columns: number[] = [];
      (grid[rowIndex] || []).forEach((entry, column) => {
        if (entry === cell) columns.push(column);
      });
      if (!columns.length) return;
      const visibleCount = columns.filter((column) => !hidden.has(column)).length;
      if (!cell.dataset.originalColspan) cell.dataset.originalColspan = String(cell.colSpan || 1);
      const originalSpan = Math.max(1, Number(cell.dataset.originalColspan) || 1);
      cell.colSpan = visibleCount || originalSpan;
      cell.classList.toggle('sipupuk-column-hidden', visibleCount === 0 || columns.every((column) => hidden.has(column)));
    });
  });
}

function sortTable(table: HTMLTableElement, columnIndex: number, direction: 'asc' | 'desc', hidden: Set<number>) {
  const visibleColumnIndex = columnIndex - Array.from(hidden).filter((column) => column < columnIndex).length;
  const { rows, grid } = buildGrid(table);
  const multiplier = direction === 'asc' ? 1 : -1;
  Array.from(table.tBodies).forEach((body) => {
    const bodyRows = Array.from(body.rows);
    const sortable = bodyRows.filter((row) => {
      const rowIndex = rows.indexOf(row);
      const cell = getCellAt(grid, rowIndex, visibleColumnIndex);
      return !!cell && cell.colSpan === 1 && !row.hasAttribute('data-no-sort');
    });
    if (sortable.length < 2) return;
    const sorted = [...sortable].sort((a, b) => {
      const aCell = getCellAt(grid, rows.indexOf(a), visibleColumnIndex);
      const bCell = getCellAt(grid, rows.indexOf(b), visibleColumnIndex);
      const aText = cellText(aCell);
      const bText = cellText(bCell);
      const aNumber = Number(aText.replace(/,/g, ''));
      const bNumber = Number(bText.replace(/,/g, ''));
      const bothNumeric = aText !== '' && bText !== '' && Number.isFinite(aNumber) && Number.isFinite(bNumber);
      const comparison = bothNumeric
        ? aNumber - bNumber
        : aText.localeCompare(bText, 'id', { numeric: true, sensitivity: 'base' });
      return comparison * multiplier;
    });
    sortable.forEach((row) => row.remove());
    sorted.forEach((row) => body.appendChild(row));
  });
}


function getExportRows(table: HTMLTableElement): any[][] {
  const customRows = table.dataset.exportRows;
  if (customRows) {
    try {
      const parsed = JSON.parse(customRows);
      if (Array.isArray(parsed)) return parsed as any[][];
    } catch {
      // Fall back to the currently rendered table if a custom export payload is invalid.
    }
  }
  const clone = table.cloneNode(true) as HTMLTableElement;
  clone.querySelectorAll('button, .sipupuk-column-sort, [data-export-ignore]').forEach((node) => node.remove());
  clone.querySelectorAll('.sipupuk-column-hidden').forEach((node) => node.remove());
  return XLSX.utils.sheet_to_json(XLSX.utils.table_to_sheet(clone), { header: 1, raw: true }) as any[][];
}

function exportTableToExcel(table: HTMLTableElement) {
  const rows = getExportRows(table);
  if (!rows.length) {
    alert('Tidak ada data tabel untuk diekspor.');
    return;
  }
  const title = table.closest<HTMLElement>('[data-export-title]')?.dataset.exportTitle
    || table.caption?.textContent?.trim()
    || 'Laporan SI-PUPUK';
  const filterInfo = table.closest<HTMLElement>('[data-export-filter]')?.dataset.exportFilter
    || table.closest<HTMLElement>('[data-filter-summary]')?.dataset.filterSummary
    || '';
  const sheet = XLSX.utils.aoa_to_sheet([
    [title],
    ...(filterInfo ? [[`Filter: ${filterInfo}`]] : []),
    [`Diekspor: ${new Date().toLocaleString('id-ID')}`],
    [],
    ...rows,
  ]);
  const titleCell = sheet['A1'];
  if (titleCell) titleCell.s = { font: { bold: true, sz: 14 } };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'Data Tabel');
  const safeFileName = title.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 90) || 'Laporan_SI_PUPUK';
  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${safeFileName}_${stamp}.xlsx`);
}

function exportTableToPdf(table: HTMLTableElement) {
  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Pop-up terblokir. Izinkan pop-up untuk mencetak atau menyimpan PDF.');
    return;
  }
  const clone = table.cloneNode(true) as HTMLTableElement;
  clone.querySelectorAll('button, .sipupuk-column-sort, [data-export-ignore]').forEach((node) => node.remove());
  clone.querySelectorAll('.sipupuk-column-hidden').forEach((node) => node.remove());
  const title = table.closest<HTMLElement>('[data-export-title]')?.dataset.exportTitle
    || table.caption?.textContent?.trim()
    || 'Laporan SI-PUPUK';
  const safeTitle = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
  const filterInfo = table.closest<HTMLElement>('[data-export-filter]')?.dataset.exportFilter
    || table.closest<HTMLElement>('[data-filter-summary]')?.dataset.filterSummary
    || '';
  const safeFilterInfo = filterInfo.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\\"/g, '&quot;').replace(/'/g, '&#39;');
  const customRows = table.dataset.exportRows;
  let printableTable = clone.outerHTML;
  if (customRows) {
    try {
      const rows = JSON.parse(customRows) as unknown[][];
      const escapeHtml = (value: unknown) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
      if (Array.isArray(rows) && rows.length) {
        const headers = rows[0] || [];
        const body = rows.slice(1);
        printableTable = `<table><thead><tr>${headers.map((cell) => `<th>${escapeHtml(cell)}</th>`).join('')}</tr></thead><tbody>${body.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      }
    } catch {
      // Keep the rendered table if the supplied export rows cannot be parsed.
    }
  }
  printWindow.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${safeTitle}</title>
    <style>
      @page { size: landscape; margin: 12mm; }
      body { font: 10px Arial, sans-serif; color: #172033; }
      h1 { font-size: 16px; margin: 0 0 8px; text-align: center; }
      p { font-size: 9px; margin: 0 0 12px; text-align: center; color: #475569; }
      table { width: 100%; border-collapse: collapse; }
      th, td { border: 1px solid #94a3b8; padding: 4px 5px; text-align: left; }
      th { background: #e2e8f0; font-weight: 700; }
      tr { break-inside: avoid; }
      thead { display: table-header-group; }
      button { display: none !important; }
    </style></head><body><h1>${safeTitle}</h1>
    <p>${safeFilterInfo ? `Filter: ${safeFilterInfo} · ` : ''}Dicetak ${new Date().toLocaleString('id-ID')}</p>${printableTable}
    <script>window.onload = () => { window.print(); };</script></body></html>`);
  printWindow.document.close();
}

function addExportActions(toolbar: HTMLDivElement, table: HTMLTableElement) {
  const actions = document.createElement('div');
  actions.className = 'sipupuk-table-export-actions';
  const context = table.closest<HTMLElement>('[data-export-container]') || table.parentElement?.parentElement || table.parentElement;
  const existingButtons = Array.from(context?.querySelectorAll('button') || [])
    .map((button) => (button.innerText || button.getAttribute('aria-label') || '').toLocaleLowerCase('id-ID'));
  const hasExcel = existingButtons.some((label) => /excel|xlsx|unduh.*excel|export.*excel/.test(label));
  const hasPdf = existingButtons.some((label) => /pdf|cetak|print|export.*pdf/.test(label));
  const makeButton = (label: string, className: string, action: () => void, title: string) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.title = title;
    button.addEventListener('click', action);
    actions.appendChild(button);
  };
  if (!hasExcel) makeButton('Excel', 'sipupuk-export-button sipupuk-export-excel', () => exportTableToExcel(table), 'Ekspor data tabel ke Excel');
  if (!hasPdf) makeButton('PDF', 'sipupuk-export-button sipupuk-export-pdf', () => exportTableToPdf(table), 'Cetak atau simpan tabel sebagai PDF');
  if (actions.childElementCount) toolbar.appendChild(actions);
}

function enhanceTable(table: HTMLTableElement) {
  if (table.dataset.sipupukEnhanced === 'true' && table.querySelector('.sipupuk-column-sort')) {
    const hidden = hiddenColumnsByTable.get(table);
    if (hidden?.size) applyHiddenColumns(table, hidden);
    return;
  }
  if (table.dataset.sipupukEnhanced === 'true') {
    table.parentElement?.querySelector(':scope > [data-sipupuk-toolbar]')?.remove();
    delete table.dataset.sipupukEnhanced;
  }
  if (!table.tHead || !table.tBodies.length) return;
  const headerRows = Array.from(table.tHead.rows);
  headerRows.forEach((row, rowIndex) => {
    const rowsToLastHeader = headerRows.length - rowIndex;
    Array.from(row.cells).forEach((cell) => {
      const spansFinalHeaderRow = Math.max(1, cell.rowSpan || 1) >= rowsToLastHeader;
      cell.classList.toggle('sipupuk-sticky-header-cell', spansFinalHeaderRow);
      cell.classList.toggle('sipupuk-nonsticky-header-cell', !spansFinalHeaderRow);
    });
  });
  const headers = getHeaderColumns(table);
  if (!headers.length) return;

  table.dataset.sipupukEnhanced = 'true';
  const host = table.closest<HTMLElement>('.overflow-x-auto, .overflow-auto, .overflow-y-auto') || table.parentElement;
  if (host) {
    host.classList.add('sipupuk-table-scroll-host');
    if (!host.style.maxHeight) host.style.maxHeight = '70vh';
  }

  const toolbar = document.createElement('div');
  toolbar.className = 'sipupuk-table-toolbar';
  toolbar.setAttribute('data-sipupuk-toolbar', 'true');

  const label = document.createElement('span');
  label.className = 'sipupuk-table-toolbar-label';
  label.textContent = 'Kolom';
  toolbar.appendChild(label);

  const details = document.createElement('details');
  details.className = 'sipupuk-column-menu';
  const summary = document.createElement('summary');
  summary.textContent = 'Atur kolom';
  details.appendChild(summary);

  const menu = document.createElement('div');
  menu.className = 'sipupuk-column-menu-list';
  const hidden = new Set<number>();
  hiddenColumnsByTable.set(table, hidden);
  headers.forEach(({ index, cell }) => {
    const item = document.createElement('label');
    item.className = 'sipupuk-column-option';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = true;
    const name = cellText(cell) || `Kolom ${index + 1}`;
    checkbox.setAttribute('aria-label', `Tampilkan kolom ${name}`);
    const text = document.createElement('span');
    text.textContent = name;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) hidden.delete(index);
      else hidden.add(index);
      applyHiddenColumns(table, hidden);
    });
    item.append(checkbox, text);
    menu.appendChild(item);

    const sortButton = document.createElement('button');
    sortButton.type = 'button';
    sortButton.className = 'sipupuk-column-sort';
    sortButton.textContent = '↕';
    sortButton.title = `Urutkan ${name} A–Z / Z–A`;
    sortButton.setAttribute('aria-label', `Urutkan kolom ${name} A-Z atau Z-A`);
    let direction: 'asc' | 'desc' = 'desc';
    sortButton.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      direction = direction === 'asc' ? 'desc' : 'asc';
      sortButton.textContent = direction === 'asc' ? '↑' : '↓';
      sortButton.title = direction === 'asc' ? `Urut A–Z: ${name}` : `Urut Z–A: ${name}`;
      sortTable(table, index, direction, hidden);
    });
    cell.appendChild(sortButton);
  });

  details.appendChild(menu);
  toolbar.appendChild(details);
  addExportActions(toolbar, table);
  table.parentElement?.insertBefore(toolbar, table);
}

export default function TableEnhancements() {
  useEffect(() => {
    const enhanceAll = () => {
      document.querySelectorAll<HTMLTableElement>('table').forEach(enhanceTable);
    };
    enhanceAll();
    const observer = new MutationObserver(() => enhanceAll());
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return null;
}
