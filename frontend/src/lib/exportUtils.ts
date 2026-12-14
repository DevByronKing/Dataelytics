/**
 * Export a given HTML element to PDF respecting current theme (lazy-loaded to keep initial bundle ultra-fast)
 */
export const exportToPDF = async (elementId: string, filename: string = 'relatorio.pdf') => {
  const element = document.getElementById(elementId);
  if (!element) {
    console.error(`Elemento com ID ${elementId} não encontrado.`);
    return;
  }

  const { default: html2pdf } = await import('html2pdf.js');
  const isLight = typeof document !== 'undefined' && document.documentElement.classList.contains('light');

  const opt = {
    margin: 0.4,
    filename,
    image: { type: 'jpeg' as const, quality: 0.98 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: isLight ? '#F0F7F4' : '#050810',
    },
    jsPDF: {
      unit: 'in' as const,
      format: 'a4' as const,
      orientation: 'landscape' as const,
    },
  };

  await html2pdf().set(opt).from(element).save();
};

/**
 * Export an array of objects to an Excel (.xlsx) file (lazy-loaded)
 */
export const exportToExcel = async <T extends Record<string, any>>(
  data: T[],
  filename: string = 'dados.xlsx',
  sheetName: string = 'Dados'
) => {
  if (!data || data.length === 0) {
    console.warn('Sem dados para exportar.');
    return;
  }

  const XLSX = await import('xlsx');
  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetName);

  XLSX.writeFile(workbook, filename);
};
