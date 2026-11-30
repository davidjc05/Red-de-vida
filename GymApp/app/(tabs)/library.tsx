// Librería: rutinas y ejercicios juntos en una sola pantalla.
// La entrenadora elige arriba entre "Rutinas" y "Ejercicios"; los clientes solo ven los ejercicios.
// Se puede abrir directamente en una de las dos con /library?tab=rutinas o ?tab=ejercicios.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { getMe } from '../../services/api';
import { Colors, Fonts } from '../../constants/colors';
import { Segmented, useWide } from '../../components/ui/kit';
import RoutinesScreen from './routines';
import ExercisesScreen from './exercises';

type Tab = 'rutinas' | 'ejercicios';

export default function LibraryScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const wide = useWide();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>(params.tab === 'ejercicios' ? 'ejercicios' : 'rutinas');

  useEffect(() => {
    getMe().then(me => setIsAdmin(me?.role === 'admin')).catch(() => setIsAdmin(false));
  }, []);

  // Si se llega desde otro sitio pidiendo una pestaña concreta (p. ej. "Asignar entrenos"), se cambia
  useEffect(() => {
    if (params.tab === 'rutinas' || params.tab === 'ejercicios') setTab(params.tab);
  }, [params.tab]);

  if (isAdmin === null) return <View style={st.screen} />;
  const showRoutines = isAdmin && tab === 'rutinas';

  return (
    <SafeAreaView style={st.screen} edges={['top']}>
      <View style={[st.head, wide && { paddingHorizontal: 32, paddingTop: 28 }]}>
        <Text style={st.title}>Librería</Text>
        <Text style={st.sub}>
          {isAdmin ? 'Tus rutinas y todos los ejercicios en un mismo sitio.' : 'Todos los ejercicios, con su explicación.'}
        </Text>
        {isAdmin && (
          <View style={{ marginTop: 14, maxWidth: 360 }}>
            <Segmented
              options={[{ key: 'rutinas', label: 'Rutinas' }, { key: 'ejercicios', label: 'Ejercicios' }]}
              value={tab}
              onChange={setTab}
            />
          </View>
        )}
      </View>
      <View style={{ flex: 1 }}>
        {showRoutines ? <RoutinesScreen embedded /> : <ExercisesScreen embedded />}
      </View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  head: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 },
  title: { fontSize: 28, fontFamily: Fonts.extrabold, color: Colors.ink, letterSpacing: -0.6 },
  sub: { fontSize: 14, fontFamily: Fonts.regular, color: Colors.textSecondary, marginTop: 4 },
});
