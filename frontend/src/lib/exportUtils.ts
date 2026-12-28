import * as XLSX from 'xlsx';
import html2pdf from 'html2pdf.js';

/**
 * Export a given HTML element to PDF
 * @param elementId The ID of the container element
 * @param filename The desired filename
 */
export const exportToPDF = (elementId: string, filename: string = 'relatorio.pdf'): boolean => {
  const element = document.getElementById(elementId);
  if (!element) {
    console.error(`Elemento com ID ${elementId} não encontrado.`);
    return false;
  }

  const isLight = document.documentElement.classList.contains('light');
  const opt = {
    margin:       0.4,
    filename:     filename,
    image:        { type: 'jpeg' as const, quality: 0.98 },
    html2canvas:  { scale: 2, useCORS: true, logging: false, backgroundColor: isLight ? '#EEF4FA' : '#090E1A' },
    jsPDF:        { unit: 'in' as const, format: 'a4' as const, orientation: 'landscape' as const }
  };

  html2pdf().set(opt).from(element).save();
  return true;
};

/**
 * Export an array of objects to an Excel (.xlsx) file
 * @param data Array of objects (rows)
 * @param filename The desired filename
 * @param sheetName The name of the worksheet
 */
export const exportToExcel = <T extends Record<string, any>>(data: T[], filename: string = 'dados.xlsx', sheetName: string = 'Sheet1'): boolean => {
  if (!data || data.length === 0) {
    console.warn('exportToExcel: sem dados para exportar.');
    return false;
  }

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  XLSX.writeFile(workbook, filename);
  return true;
};
