import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

// Los permisos NO se definen acá: los entrega el backend (GET /api/carpa/permisos, definidos en
// backend/middleware/permisosCarpa.js). El frontend solo los usa para mostrar u ocultar botones;
// el que realmente bloquea es el backend con 403.
export type PermisoCarpa =
  | 'ventas_crear' | 'ventas_reimprimir' | 'ventas_anular_propias_caja' | 'ventas_anular_cualquiera' | 'ventas_hora_anterior_caja' | 'ventas_fecha_anterior'
  | 'cajas_operar' | 'cajas_ver_todas' | 'cajas_reabrir'
  | 'productos_ver' | 'productos_crear' | 'productos_editar' | 'productos_importar'
  | 'mov_reposicion' | 'mov_merma' | 'mov_carga_inicial' | 'mov_ajuste' | 'mov_anular'
  | 'resumen_caja' | 'resumen_completo' | 'exportar'
  | 'eventos_gestionar' | 'ver_otros_eventos' | 'ver_otras_fechas';

type Mapa = Partial<Record<PermisoCarpa, boolean>>;
interface Ctx { permisos: Mapa; cargado: boolean; puede: (p: PermisoCarpa) => boolean }

const API = (import.meta.env as Record<string, string>).VITE_API_URL;
const PermisosContext = createContext<Ctx>({ permisos: {}, cargado: false, puede: () => false });

export function PermisosCarpaProvider({ children }: { children: ReactNode }) {
  const [permisos, setPermisos] = useState<Mapa>({});
  const [cargado, setCargado] = useState(false);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const t = localStorage.getItem('sc_token');
        const r = await fetch(`${API}/carpa/permisos`, { headers: { Authorization: `Bearer ${t}` } });
        const d = await r.json();
        if (vivo && r.ok) setPermisos(d.permisos ?? {});
      } catch { /* sin permisos: todo oculto, el backend igual decide */ }
      finally { if (vivo) setCargado(true); }
    })();
    return () => { vivo = false; };
  }, []);

  // Mientras no se conocen (o si falla la carga) nada se muestra: por defecto, sin permiso
  const puede = (p: PermisoCarpa) => permisos[p] === true;
  return <PermisosContext.Provider value={{ permisos, cargado, puede }}>{children}</PermisosContext.Provider>;
}

export const usePermisosCarpa = () => useContext(PermisosContext);
