import { METODOS, sumBy, fechaHora } from './utils.js';

const ROSA = 'FFE0506B', ROSA_L = 'FFFDECEF', GRIS = 'FF6B6B6B', VERDE = 'FF2B8A3E', ROJO = 'FFC92A2A';
const FMT = '"S/" #,##0.00';
const borde = { style: 'thin', color: { argb: 'FFE5E5E5' } };
const bordes = { top: borde, bottom: borde, left: borde, right: borde };

function titulo(ws, texto, sub, cols) {
  ws.mergeCells(1, 1, 1, cols);
  const t = ws.getCell(1, 1);
  t.value = texto; t.font = { name: 'Calibri', size: 18, bold: true, color: { argb: 'FFFFFFFF' } };
  t.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSA } };
  t.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 34;
  ws.mergeCells(2, 1, 2, cols);
  const s = ws.getCell(2, 1);
  s.value = sub; s.font = { italic: true, size: 10, color: { argb: GRIS } };
  s.alignment = { indent: 1 };
}

function encabezado(row) {
  row.eachCell(c => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFC23A55' } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = bordes;
  });
  row.height = 24;
}

function tabla(ws, fila, cols, filas, { moneda = [], total = null } = {}) {
  encabezado(ws.getRow(fila));
  cols.forEach((c, i) => { ws.getRow(fila).getCell(i + 1).value = c.h; ws.getColumn(i + 1).width = c.w; });
  encabezado(ws.getRow(fila));
  filas.forEach((vals, k) => {
    const r = ws.getRow(fila + 1 + k);
    vals.forEach((v, i) => {
      const c = r.getCell(i + 1); c.value = v; c.border = bordes;
      if (moneda.includes(i)) { c.numFmt = FMT; c.alignment = { horizontal: 'right' }; }
      if (k % 2) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF8F9' } };
    });
  });
  const fin = fila + filas.length;
  if (total && filas.length) {
    const r = ws.getRow(fin + 1);
    r.getCell(1).value = 'TOTAL';
    total.forEach(i => {
      const L = String.fromCharCode(65 + i);
      r.getCell(i + 1).value = { formula: `SUM(${L}${fila + 1}:${L}${fin})` };
      r.getCell(i + 1).numFmt = moneda.includes(i) ? FMT : '0';
    });
    for (let i = 1; i <= cols.length; i++) {
      const c = r.getCell(i);
      c.font = { bold: true }; c.border = { ...bordes, top: { style: 'medium', color: { argb: ROSA } } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSA_L } };
      if (i > 1) c.alignment = { horizontal: 'right' };
    }
  }
  return fin;
}

export async function exportarExcel({ ventas, gastos, fidelidad = {}, desde, hasta }) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'DULCERUTA'; wb.created = new Date();
  const periodo = desde === hasta ? desde : `${desde} al ${hasta}`;
  const sub = `Periodo: ${periodo}  ·  Generado: ${fechaHora(new Date().toISOString())}`;
  const view = [{ showGridLines: false, state: 'frozen', ySplit: 4 }];

  const items = ventas.flatMap(v => v.venta_items);
  const totVentas = ventas.reduce((a, v) => a + Number(v.total), 0);
  const totGastos = gastos.reduce((a, g) => a + Number(g.monto), 0);
  const totDesc = ventas.reduce((a, v) => a + Number(v.descuento), 0);

  // ---------- Resumen ----------
  const rs = wb.addWorksheet('Resumen', { views: [{ showGridLines: false }] });
  titulo(rs, 'DULCERUTA · Reporte de ventas', sub, 4);
  rs.columns = [{ width: 34 }, { width: 18 }, { width: 4 }, { width: 40 }];
  const kpis = [
    ['Ventas totales', totVentas, FMT], ['(−) Gastos', totGastos, FMT],
    ['GANANCIA NETA', null, FMT], ['N° de ventas', ventas.length, '0'],
    ['Ticket promedio', ventas.length ? totVentas / ventas.length : 0, FMT], ['Descuentos otorgados', totDesc, FMT],
    ['Fidelidad · clientes nuevos', fidelidad.nuevos || 0, '0'], ['Fidelidad · sellos entregados', fidelidad.sellos || 0, '0'],
    ['Fidelidad · premios canjeados', fidelidad.premiosN || 0, '0'], ['Fidelidad · valor de premios (precio lista)', fidelidad.premiosVal || 0, FMT],
  ];
  kpis.forEach(([l, v, f], i) => {
    const r = rs.getRow(4 + i);
    r.getCell(1).value = l;
    const c = r.getCell(2);
    c.value = l === 'GANANCIA NETA' ? { formula: 'B4-B5', result: totVentas - totGastos } : v;
    c.numFmt = f; c.alignment = { horizontal: 'right' };
    [r.getCell(1), c].forEach(x => { x.border = bordes; x.font = { size: 12, bold: l === 'GANANCIA NETA' }; });
    r.height = 22;
    if (l === 'GANANCIA NETA') {
      [r.getCell(1), c].forEach(x => { x.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ROSA_L } }; });
      c.font = { size: 14, bold: true, color: { argb: totVentas - totGastos < 0 ? ROJO : VERDE } };
    }
  });

  let fila = 4 + kpis.length + 2;
  const bloque = (t, datos, cab, moneda) => {
    rs.getCell(fila, 1).value = t; rs.getCell(fila, 1).font = { bold: true, size: 13, color: { argb: 'FFC23A55' } };
    fila++;
    rs.getRow(fila).getCell(1).value = cab[0]; rs.getRow(fila).getCell(2).value = cab[1]; encabezado(rs.getRow(fila));
    datos.forEach(([a, b], i) => {
      const r = rs.getRow(fila + 1 + i);
      r.getCell(1).value = a; r.getCell(2).value = b;
      r.getCell(1).border = bordes; r.getCell(2).border = bordes;
      if (moneda) r.getCell(2).numFmt = FMT;
    });
    fila += datos.length + 3;
  };
  bloque('Ventas por día', sumBy(ventas, v => new Date(v.fecha).toLocaleDateString('es-PE'), v => Number(v.total)).sort((a, b) => {
    const p = s => s.split('/').reverse().join(''); return p(a[0]) < p(b[0]) ? -1 : 1;
  }), ['Día', 'Total'], true);
  bloque('Ventas por método de pago', sumBy(ventas, v => METODOS[v.metodo_pago], v => Number(v.total)), ['Método', 'Total'], true);
  bloque('Ventas por categoría', sumBy(items, i => ({ frapes: 'Frapes', bebidas: 'Bebidas' })[i.categoria] || 'Fresas con crema', i => Number(i.total)), ['Categoría', 'Total'], true);
  bloque('Gastos por concepto', sumBy(gastos, g => g.concepto, g => Number(g.monto)), ['Concepto', 'Total'], true);
  bloque('Productos más vendidos', sumBy(items, i => `${i.producto} ${i.tamano}`, i => i.cantidad).slice(0, 15), ['Producto', 'Unidades'], false);

  // ---------- Ventas (detalle) ----------
  const wv = wb.addWorksheet('Ventas', { views: view });
  titulo(wv, 'Detalle de ventas', sub, 9);
  const filasV = ventas.flatMap(v => v.venta_items.map(i => [
    v.id, new Date(v.fecha), `${i.producto} ${i.tamano}`, i.cantidad, Number(i.precio_unit),
    i.toppings.length, Number(i.total), METODOS[v.metodo_pago], v.nota || '',
  ]));
  const fv = tabla(wv, 4, [
    { h: 'Venta #', w: 10 }, { h: 'Fecha y hora', w: 18 }, { h: 'Producto', w: 30 }, { h: 'Cant.', w: 8 },
    { h: 'Precio unit.', w: 14 }, { h: 'Toppings', w: 10 }, { h: 'Total línea', w: 14 }, { h: 'Pago', w: 14 }, { h: 'Nota', w: 28 },
  ], filasV, { moneda: [4, 6], total: [3, 6] });
  for (let r = 5; r <= fv; r++) wv.getCell(r, 2).numFmt = 'dd/mm/yyyy hh:mm';
  wv.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4, column: 9 } };

  // ---------- Gastos ----------
  const wg = wb.addWorksheet('Gastos', { views: view });
  titulo(wg, 'Detalle de gastos', sub, 4);
  const fg = tabla(wg, 4, [{ h: 'Fecha', w: 14 }, { h: 'Concepto', w: 34 }, { h: 'Monto', w: 14 }, { h: 'Nota', w: 34 }],
    gastos.map(g => [new Date(g.fecha + 'T00:00:00'), g.concepto, Number(g.monto), g.nota || '']), { moneda: [2], total: [2] });
  for (let r = 5; r <= fg; r++) wg.getCell(r, 1).numFmt = 'dd/mm/yyyy';

  for (const ws of wb.worksheets) {
    ws.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  }

  const buf = await wb.xlsx.writeBuffer();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `Reporte_DULCERUTA_${desde}_${hasta}.xlsx`; a.click();
}
