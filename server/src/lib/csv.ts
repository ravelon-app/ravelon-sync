/**
 * CSV for admin exports.
 *
 * Every cell is quoted, and a cell a spreadsheet would read as a formula
 * (`=`, `+`, `-`, `@`, tab or carriage return first) is prefixed with an
 * apostrophe, so an email address or display name chosen by a user cannot run
 * as a formula on the administrator's machine.
 */
export function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function toCsv(header: string[], rows: unknown[][]): string {
  return `${[header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
