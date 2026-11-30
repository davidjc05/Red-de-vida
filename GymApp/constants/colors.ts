// Estilo "Lima" (versión web moderna): fondo casi blanco, tarjetas blancas con sombra suave y acentos amarillo lima.
// Regla de oro: el lima va siempre DE FONDO (botones, pastillas, barras). Para textos e iconos
// se usa `ink` o `accent`, porque el lima como letra sobre blanco no se lee.
export const Colors = {
  primary: '#E3EF45',      // amarillo lima: botones, lo seleccionado, barras de progreso
  primaryDark: '#B9C615',  // lima oscuro: bordes de lo pendiente
  primaryLight: '#F6F9D2', // lima muy suave: fondo de lo seleccionado, etiquetas
  primaryMid: '#EDF57E',   // lima medio: pestaña activa, avatar

  ink: '#16181D',          // texto e iconos encima del lima
  accent: '#5E6600',       // verde oliva legible para enlaces y números destacados sobre blanco

  white: '#FFFFFF',
  background: '#F6F7F2',   // fondo de todas las pantallas
  surface: '#FFFFFF',      // tarjetas

  textPrimary: '#16181D',
  textSecondary: '#6B6E66',
  textMuted: '#6E716A',    // 5,5:1 sobre blanco (accesibilidad WCAG AA)

  border: '#ECEEE6',
  inputBg: '#FFFFFF',

  success: '#1E8C52',
  successLight: '#E2F3E9',
  error: '#C2413B',
  errorLight: '#FBE5E3',
  warning: '#8A5A00',
  warningLight: '#FFF1CC',
};

// Sombra muy suave de las tarjetas blancas
export const CardShadow = {
  shadowColor: '#2E3320',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.07,
  shadowRadius: 18,
  elevation: 2,
};

// Brillo lima debajo de los botones principales (en forma de pastilla)
export const ButtonShadow = {
  shadowColor: '#B9C615',
  shadowOffset: { width: 0, height: 8 },
  shadowOpacity: 0.45,
  shadowRadius: 16,
  elevation: 4,
};

// Letra Plus Jakarta Sans (se carga en app/_layout.tsx)
export const Fonts = {
  regular: 'PlusJakartaSans-Regular',
  semibold: 'PlusJakartaSans-SemiBold',
  bold: 'PlusJakartaSans-Bold',
  extrabold: 'PlusJakartaSans-ExtraBold',
};

// Esquinas redondeadas comunes
export const Radius = { card: 22, tile: 18, pill: 999 };

// A partir de este ancho (ordenador / tablet en horizontal) se usa el diseño con menú lateral
export const WIDE_BREAKPOINT = 900;
