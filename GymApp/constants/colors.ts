// Estilo "Limón": fondo amarillo suave, amarillo fuerte para lo importante y letra oscura.
// Regla de oro: el amarillo va siempre DE FONDO. Para textos e iconos se usa `ink` o `accent`,
// porque el amarillo como letra sobre blanco no se lee.
export const Colors = {
  primary: '#FFC400',      // amarillo fuerte: botones, lo seleccionado, barras de progreso
  primaryDark: '#E0A800',  // amarillo oscuro: sombra de los botones y bordes
  primaryLight: '#FFF1B0', // amarillo muy suave: fondo de lo seleccionado, etiquetas
  primaryMid: '#FFE15C',   // amarillo medio: pestaña activa, avatar

  ink: '#1F1B0E',          // texto e iconos encima del amarillo
  accent: '#8A6100',       // "amarillo legible" para enlaces y números destacados sobre blanco

  white: '#FFFFFF',
  background: '#FFF7D1',   // fondo de todas las pantallas
  surface: '#FFFFFF',      // tarjetas

  textPrimary: '#1F1B0E',
  textSecondary: '#6A6142',
  textMuted: '#6E6545',    // 5,5:1 sobre blanco (accesibilidad WCAG AA)

  border: '#F1E4B0',
  inputBg: '#FFFFFF',

  success: '#1E8C52',
  successLight: '#E2F3E9',
  error: '#C2413B',
};

// Sombra suave y cálida de las tarjetas
export const CardShadow = {
  shadowColor: '#785A00',
  shadowOffset: { width: 0, height: 6 },
  shadowOpacity: 0.12,
  shadowRadius: 14,
  elevation: 3,
};

// Letra Plus Jakarta Sans (se carga en app/_layout.tsx)
export const Fonts = {
  regular: 'PlusJakartaSans-Regular',
  semibold: 'PlusJakartaSans-SemiBold',
  bold: 'PlusJakartaSans-Bold',
  extrabold: 'PlusJakartaSans-ExtraBold',
};
