// Estilo "Lima": fondo casi blanco, tarjetas blancas con sombra suave y acentos amarillo lima.
// Regla de oro: el lima va siempre DE FONDO (botones, pastillas, barras). Para textos e iconos
// se usa `ink` o `accent`, porque el lima como letra sobre blanco no se lee.
export const Colors = {
  primary: '#E6F03C',      // amarillo lima: botones, lo seleccionado, barras de progreso
  primaryDark: '#C8D21C',  // lima oscuro: bordes de lo pendiente
  primaryLight: '#F6F9CF', // lima muy suave: fondo de lo seleccionado, etiquetas
  primaryMid: '#EEF57A',   // lima medio: pestaña activa, avatar

  ink: '#1B1D17',          // texto e iconos encima del lima
  accent: '#5E6600',       // verde oliva legible para enlaces y números destacados sobre blanco

  white: '#FFFFFF',
  background: '#F8F9F4',   // fondo de todas las pantallas
  surface: '#FFFFFF',      // tarjetas

  textPrimary: '#1B1D17',
  textSecondary: '#6B6E66',
  textMuted: '#6E716A',    // 5,5:1 sobre blanco (accesibilidad WCAG AA)

  border: '#ECEEE4',
  inputBg: '#FFFFFF',

  success: '#1E8C52',
  successLight: '#E2F3E9',
  error: '#C2413B',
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
  shadowColor: '#C8D21C',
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
