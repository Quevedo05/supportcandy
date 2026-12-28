export interface CarpaEvento {
  id: number;
  nombre: string;
  lugar: string | null;
  fecha_inicio: string;
  fecha_fin: string | null;
  activo: 0 | 1;
}

export interface CarpaProducto {
  id: number;
  nombre: string;
  categoria: string | null;
  unidad: string;
  precio: number;
  stock_minimo: number;
  activo: 0 | 1;
  creado_en: string;
  // agregados por GET /productos
  stock_actual: number;
  llevado: number;
  repuesto: number;
  vendido: number;
  merma: number;
  ajustes: number;
}

export type TipoMovimiento = 'carga_inicial' | 'reposicion' | 'venta' | 'merma' | 'ajuste';

export interface CarpaMovimiento {
  id: number;
  evento_id: number;
  producto_id: number;
  producto_nombre: string;
  venta_id: number | null;
  tipo: TipoMovimiento;
  cantidad: number;
  precio_unitario: number | null;
  observacion: string | null;
  usuario_id: number;
  fecha: string;
  creado_en: string;
  anulado: 0 | 1;
  anulado_por: number | null;
  anulado_en: string | null;
}

export const TIPO_LABEL: Record<TipoMovimiento, string> = {
  carga_inicial: 'Carga inicial',
  reposicion: 'Reposición',
  venta: 'Venta',
  merma: 'Merma',
  ajuste: 'Ajuste',
};
