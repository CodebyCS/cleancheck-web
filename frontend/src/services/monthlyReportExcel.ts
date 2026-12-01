import type { CellObject, Row, SheetData } from 'write-excel-file/browser'
import type { MonthlyReport, ReportTotal } from './monthlyReport'
import { rateTaskTypeLabel } from './rates'
import { amountSourceLabels } from './serviceEntries'

const teal = '#00545F'
const columnWidths = [34, 15, 32, 29, 28, 17, 15, 17, 11, 14]

function amountCell(value: string): CellObject {
  return {
    value: Number(value),
    type: Number,
    format: '#,##0.00',
    align: 'right',
  }
}

function totalRow(
  label: string,
  total: ReportTotal,
  status: MonthlyReport['status'],
  backgroundColor: string,
): Row {
  const cells: CellObject[] = [
    { value: label },
    {},
    {},
    { value: `${total.services} ${total.services === 1 ? 'serviço' : 'serviços'}` },
    {},
    amountCell(total.original_total),
    amountCell(total.adjustments_total),
    amountCell(total.total),
    { value: total.currency },
    { value: status },
  ]

  return cells.map((cell): CellObject => ({
    ...cell,
    backgroundColor,
    fontWeight: 'bold',
    textColor: teal,
    height: 22,
    alignVertical: 'center',
  }))
}

export async function downloadMonthlyReportExcel(report: MonthlyReport): Promise<void> {
  const { default: writeExcelFile } = await import('write-excel-file/browser')

  const monthLabel = new Intl.DateTimeFormat('pt-PT', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${report.month}-01T00:00:00Z`))

  const headers = [
    'Prestador', 'Data', 'Imóvel', 'Tipo de tarefa', 'Origem do valor',
    'Valor original', 'Ajustes', 'Valor final', 'Moeda', 'Estado',
  ]

  const rows: SheetData = [
    [{
      value: `Relatório mensal · ${monthLabel}`,
      columnSpan: headers.length,
      fontSize: 18,
      fontWeight: 'bold',
      textColor: teal,
      height: 30,
      alignVertical: 'center',
    }],
    [{
      value: 'Valores apurados por serviço',
      columnSpan: headers.length,
      textColor: '#40666C',
      height: 22,
    }],
    headers.map((value): CellObject => ({
      value,
      backgroundColor: teal,
      textColor: '#FFFFFF',
      fontWeight: 'bold',
      height: 24,
      alignVertical: 'center',
    })),
  ]

  for (const provider of report.providers) {
    const name = provider.name ?? `Prestador #${provider.service_provider_id}`

    for (const entry of provider.entries) {
      rows.push([
        { value: name },
        {
          value: new Date(`${entry.service_date.slice(0, 10)}T00:00:00Z`),
          type: Date,
          format: 'dd/mm/yyyy',
        },
        { value: entry.property_name ?? `Imóvel #${entry.property_id}` },
        { value: rateTaskTypeLabel(entry.task_type) },
        { value: amountSourceLabels[entry.amount_source] ?? entry.amount_source },
        amountCell(entry.amount),
        amountCell(entry.adjustments_total),
        amountCell(entry.final_amount),
        { value: entry.currency },
        { value: report.status },
      ])
    }
  }

  rows.push([], [{
    value: 'Totais',
    fontSize: 13,
    fontWeight: 'bold',
    textColor: teal,
    height: 23,
  }])

  for (const provider of report.providers) {
    const name = provider.name ?? `Prestador #${provider.service_provider_id}`

    for (const total of provider.totals) {
      rows.push(totalRow(`Subtotal · ${name}`, total, report.status, '#F0F6F7'))
    }
  }

  for (const total of report.totals) {
    rows.push(totalRow('Total geral', total, report.status, '#D2E7E9'))
  }

  await writeExcelFile(rows, {
    sheet: 'Relatório mensal',
    columns: columnWidths.map((width) => ({ width })),
    stickyRowsCount: 3,
    showGridLines: false,
  }).toFile(`relatorio-mensal-${report.month}.xlsx`)
}