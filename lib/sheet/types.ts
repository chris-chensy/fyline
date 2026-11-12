export interface CellStyle {
  bold?: boolean;
  background?: string | null;
  color?: string | null;
  format?: string | null;
  align?: "left" | "center" | "right";
  size?: number;
}

export interface SheetWriter {
  setValue(row: number, col: number, value: string | number | null): void;
  setFormula(row: number, col: number, formula: string | null): void;
  getValue(row: number, col: number): string | number | null;
  getFormula(row: number, col: number): string | null;
  applyStyle(row: number, col: number, numRows: number, numCols: number, style: CellStyle): void;
  getStyle(row: number, col: number): CellStyle;
  insertRows(beforeRow: number, count: number): void;
  setColumnWidth(col: number, width: number): void;
  hideColumns(startCol: number, count: number): void;
  setFreeze(rows: number, cols: number): void;
  setRowHeight(row: number, height: number): void;
  merge(row: number, col: number, numRows: number, numCols: number): void;
  setSheetName(name: string): void;
  reveal(row: number, col: number): void;
}

export interface CellRecord {
  value: string | number | null;
  formula: string | null;
  style: CellStyle;
}

export class MemorySheet implements SheetWriter {
  private cells = new Map<string, CellRecord>();
  readonly widths = new Map<number, number>();
  readonly hidden = new Set<number>();
  freeze = { rows: 0, cols: 0 };
  readonly merges: { row: number; col: number; numRows: number; numCols: number }[] = [];
  readonly heights = new Map<number, number>();
  sheetName = "FY";

  private key(row: number, col: number): string {
    return `${row}:${col}`;
  }

  private ensure(row: number, col: number): CellRecord {
    const key = this.key(row, col);
    let cell = this.cells.get(key);
    if (!cell) {
      cell = { value: null, formula: null, style: {} };
      this.cells.set(key, cell);
    }
    return cell;
  }

  setValue(row: number, col: number, value: string | number | null): void {
    const cell = this.ensure(row, col);
    cell.value = value;
    if (value == null) cell.formula = null;
  }

  setFormula(row: number, col: number, formula: string | null): void {
    const cell = this.ensure(row, col);
    cell.formula = formula;
    if (formula) cell.value = null;
  }

  getValue(row: number, col: number): string | number | null {
    return this.cells.get(this.key(row, col))?.value ?? null;
  }

  getFormula(row: number, col: number): string | null {
    return this.cells.get(this.key(row, col))?.formula ?? null;
  }

  applyStyle(row: number, col: number, numRows: number, numCols: number, style: CellStyle): void {
    for (let r = row; r < row + numRows; r += 1) {
      for (let c = col; c < col + numCols; c += 1) {
        const cell = this.ensure(r, c);
        cell.style = { ...cell.style, ...style };
      }
    }
  }

  getStyle(row: number, col: number): CellStyle {
    return { ...(this.cells.get(this.key(row, col))?.style ?? {}) };
  }

  insertRows(beforeRow: number, count: number): void {
    const next = new Map<string, CellRecord>();
    for (const [key, cell] of this.cells) {
      const [row, col] = key.split(":").map(Number);
      const shifted = row >= beforeRow ? row + count : row;
      next.set(this.key(shifted, col), cell);
    }
    this.cells = next;
  }

  setColumnWidth(col: number, width: number): void {
    this.widths.set(col, width);
  }

  hideColumns(startCol: number, count: number): void {
    for (let col = startCol; col < startCol + count; col += 1) this.hidden.add(col);
  }

  setFreeze(rows: number, cols: number): void {
    this.freeze = { rows, cols };
  }

  setRowHeight(row: number, height: number): void {
    this.heights.set(row, height);
  }

  merge(row: number, col: number, numRows: number, numCols: number): void {
    this.merges.push({ row, col, numRows, numCols });
  }

  setSheetName(name: string): void {
    this.sheetName = name;
  }

  reveal(): void {}
}
