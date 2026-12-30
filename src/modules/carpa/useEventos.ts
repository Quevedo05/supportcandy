import { useState, useEffect, useCallback } from 'react';
import type { CarpaEvento } from './carpa.types';

const API = (import.meta.env as Record<string, string>).VITE_API_URL;

// Carga todos los eventos (más nuevo primero) y calcula el de por defecto: el activo, o si no hay, el más reciente.
export function useEventos() {
  const [eventos, setEventos] = useState<CarpaEvento[] | null>(null);
  const [error, setError] = useState('');

  const recargar = useCallback(async () => {
    try {
      const t = localStorage.getItem('sc_token');
      const r = await fetch(`${API}/carpa/eventos`, { headers: { Authorization: `Bearer ${t}` } });
      const d = await r.json();
      if (!r.ok) { setError(d.error ?? 'No se pudieron cargar los eventos.'); setEventos([]); return; }
      setError('');
      setEventos(d.eventos ?? []);
    } catch { setError('Error de conexión.'); setEventos([]); }
  }, []);

  useEffect(() => { recargar(); }, [recargar]);

  const porDefecto = eventos ? (eventos.find(e => Number(e.activo) === 1) ?? eventos[0] ?? null) : null;
  return { eventos, error, porDefecto, recargar };
}
