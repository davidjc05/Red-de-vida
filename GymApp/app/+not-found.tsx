// Cualquier dirección que no existe (por ejemplo la antigua pantalla "Progreso", que ya no está)
// vuelve a la entrada de la app, que lleva a cada uno a su pantalla de inicio.
import { Redirect } from 'expo-router';

export default function NotFound() {
  return <Redirect href="/" />;
}
