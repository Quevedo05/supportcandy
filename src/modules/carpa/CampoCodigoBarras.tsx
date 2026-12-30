import { useState, type RefObject } from 'react';
import type { CarpaProducto } from './carpa.types';

// Lector USB de código de barras: funciona como un teclado que escribe el código y manda Enter.
// El código se maneja siempre como TEXTO (ceros a la izquierda incluidos).

export function normalizarCodigo(raw: string): string {
  return raw.trim();
}

// Producto que ya usa ese código (distinto de exceptId), o null
export function productoConCodigo(productos: CarpaProducto[], codigo: string, exceptId = 0): CarpaProducto | null {
  const c = normalizarCodigo(codigo);
  if (!c) return null;
  return productos.find(p => p.id !== exceptId && p.codigo_barras === c) ?? null;
}

export function CampoCodigoBarras({ value, onChange, productos, exceptId = 0, siguienteRef, autoFocus, error }: {
  value: string;
  onChange: (v: string) => void;
  productos: CarpaProducto[];
  exceptId?: number;
  siguienteRef?: RefObject<HTMLInputElement>;   // a dónde pasa el foco al leer un código
  autoFocus?: boolean;
  error?: string;
}) {
  const [aviso, setAviso] = useState('');

  const revisar = (v: string): boolean => {
    const dup = productoConCodigo(productos, v, exceptId);
    setAviso(dup ? `Ese código ya es del producto "${dup.nombre}".` : '');
    return !dup;
  };

  const mostrado = aviso || error || '';
  return (
    <div>
      <input
        type="text"
        data-testid="input-codigo-barras"
        autoComplete="off"
        autoFocus={autoFocus}
        className={`w-full px-3 py-2 border rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500 ${mostrado ? 'border-red-400' : 'border-gray-300'}`}
        placeholder="Escaneá o escribí el código (opcional)"
        value={value}
        maxLength={50}
        onChange={e => { onChange(e.target.value); if (aviso) setAviso(''); }}
        onBlur={e => { if (e.target.value.trim()) revisar(e.target.value); }}
        onKeyDown={e => {
          if (e.key !== 'Enter') return;
          // El lector manda Enter al terminar: no envía el formulario; pasa el foco al nombre
          e.preventDefault();
          e.stopPropagation();
          if (!value.trim()) { siguienteRef?.current?.focus(); return; }
          if (revisar(value)) siguienteRef?.current?.focus();
          else e.currentTarget.select();   // el próximo escaneo reemplaza al código repetido
        }}
      />
      {mostrado && <p data-testid="error-codigo-barras" className="text-xs text-red-600 mt-1">{mostrado}</p>}
    </div>
  );
}
