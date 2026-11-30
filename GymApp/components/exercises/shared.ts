import { StyleSheet } from 'react-native';

// Colores, textos y tipos que comparten las piezas de la pantalla de ejercicios.

export const G = {
  primary:     '#E6F03C',   // lima (estilo Lima): botones
  primaryDark: '#EEF57A',   // lima medio: filtro activo
  primaryLt:   '#F6F9CF',
  ink:         '#1B1D17',   // texto encima del lima
  accent:      '#5E6600',   // texto destacado sobre blanco
  white:       '#FFFFFF',
  bgPage:      '#F8F9F4',
  border:      '#ECEEE4',
  textMain:    '#1B1D17',
  textSub:     '#6B6E66',
  textHint:    '#888780',
  danger:      '#E24B4A',
};

export const FC  = 'PlusJakartaSans-ExtraBold';
export const FB  = 'PlusJakartaSans-Regular';
export const FBB = 'PlusJakartaSans-Bold';

export type Exercise = {
  id: number;
  name: string;
  muscle_group: string;
  description?: string;
  image_url?: string;
  video_url?: string;
};

export const MUSCLE_GROUPS = ['Todos', 'Calentamiento', 'Pecho', 'Espalda', 'Piernas', 'Hombros', 'Bíceps', 'Tríceps', 'Abdomen'];

export const GROUP_COLORS: Record<string, { bg: string; text: string; accent: string }> = {
  Pecho:   { bg: '#EAF3DE', text: '#27500A', accent: '#3B6D11' },
  Espalda: { bg: '#EEF2FF', text: '#3730A3', accent: '#6366F1' },
  Piernas: { bg: '#FEF3C7', text: '#92400E', accent: '#F59E0B' },
  Hombros: { bg: '#FCE7F3', text: '#9D174D', accent: '#EC4899' },
  Bíceps:  { bg: '#E0F2FE', text: '#075985', accent: '#0EA5E9' },
  Tríceps: { bg: '#F0FDF4', text: '#14532D', accent: '#22C55E' },
  Abdomen: { bg: '#FFF7ED', text: '#9A3412', accent: '#F97316' },
  Calentamiento: { bg: '#FEF9C3', text: '#854D0E', accent: '#EAB308' },
  default: { bg: '#F1F5F9', text: '#475569', accent: '#A3A69B' },
};

export const EMPTY_FORM = {
  name: '', muscle_group: 'Pecho', description: '', image_url: '', video_url: '',
};

// Etiqueta del grupo muscular (la usan la tarjeta y el detalle)
export const badge = StyleSheet.create({
  box: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
    marginTop: 2,
  },

  text: {
    fontSize: 12,
    lineHeight: 16,
    fontFamily: FBB,
  },
});
