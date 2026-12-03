// Estado de un entreno asignado. Lo calcula el servidor (campo "state") con las series apuntadas
// y la fecha en hora de España:
//   today     → es hoy y faltan series: se pueden apuntar los pesos
//   upcoming  → otro día más adelante: todavía no se puede registrar
//   completed → apuntó todas las series de la rutina
//   partial   → el día pasó con solo algunas series apuntadas
//   missed    → el día pasó sin apuntar nada ("No entrenado / No registrado")
//   declined  → avisó de que no podía entrenar
export type WorkoutState = 'today' | 'upcoming' | 'completed' | 'partial' | 'missed' | 'declined';

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Por si el servidor todavía no envía "state" (versión anterior): se deduce como antes.
export function stateOf(a: any): WorkoutState {
  if (a?.state) return a.state as WorkoutState;
  const d = String(a?.date ?? a?.due_date ?? '').slice(0, 10);
  const today = ymd(new Date());
  if (a?.status === 'confirmed') return 'completed';
  if (a?.status === 'declined') return 'declined';
  if (d < today) return 'missed';
  return d === today ? 'today' : 'upcoming';
}

export const STATE_INFO: Record<WorkoutState, { label: string; tone: 'ok' | 'bad' | 'warn' | 'lime' | 'muted'; bg: string; fg: string }> = {
  completed: { label: 'Completado', tone: 'ok', bg: '#DCFCE7', fg: '#166534' },
  today: { label: 'Hoy', tone: 'lime', bg: '#F1F8C8', fg: '#4D5500' },
  upcoming: { label: 'Pendiente', tone: 'warn', bg: '#FEF3C7', fg: '#92400E' },
  partial: { label: 'Incompleto', tone: 'warn', bg: '#FFEDD5', fg: '#9A3412' },
  missed: { label: 'No registrado', tone: 'bad', bg: '#FEE2E2', fg: '#991B1B' },
  declined: { label: 'No puede', tone: 'muted', bg: '#F1F2EC', fg: '#4B4E45' },
};

export const stateLabel = (a: any) => STATE_INFO[stateOf(a)].label;

// Series apuntadas en texto, p. ej. "40 kg × 10 · 42,5 kg × 8"
export function setsText(sets: { kg?: number | null; reps?: number | null }[]) {
  return sets.map(s => `${String(s.kg ?? 0).replace('.', ',')} kg × ${s.reps ?? 0}`).join(' · ');
}
