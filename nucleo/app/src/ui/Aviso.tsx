import { useEffect, useState } from 'react';
let mostrar: (t: string, tipo?: 'ok' | 'erro') => void = () => {};
export const aviso = (t: string, tipo: 'ok' | 'erro' = 'ok') => mostrar(t, tipo);
export function Avisos() {
  const [m, setM] = useState<{ t: string; tipo: string; n: number } | null>(null);
  useEffect(() => { mostrar = (t, tipo = 'ok') => setM({ t, tipo, n: Date.now() }); }, []);
  useEffect(() => { if (!m) return; const id = setTimeout(() => setM(null), 3200); return () => clearTimeout(id); }, [m]);
  if (!m) return null;
  return <div role="status" className={`fixed left-1/2 -translate-x-1/2 bottom-6 z-50 px-4 py-3 rounded-xl text-white font-semibold shadow-xl ${m.tipo === 'erro' ? 'bg-red-700' : 'bg-emerald-700'}`}>{m.t}</div>;
}
