import { Tabs, Redirect, useRouter } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';
import { Colors, Fonts } from '../../constants/colors';
import { useEffect, useState } from 'react';
import { getMe, getToken, setOnUnauthorized } from '../../services/api';

import {
  House,
  CalendarDays,
  Dumbbell,
  Repeat,
  Activity,
  User,
} from 'lucide-react-native';

// Icono de pestaña: la activa lleva una pastilla lima detrás
function TabIcon({ Icon, color, focused }: { Icon: React.ComponentType<{ size?: number; color?: string }>; color: string; focused: boolean }) {
  return (
    <View style={{
      backgroundColor: focused ? Colors.primaryMid : 'transparent',
      borderRadius: 14, paddingHorizontal: 16, paddingVertical: 4,
    }}>
      <Icon size={20} color={color} />
    </View>
  );
}

export default function TabsLayout() {
  const router = useRouter();
  const [user, setUser] = useState<any | null>(null);
  const [ready, setReady] = useState(false);
  const [loggedOut, setLoggedOut] = useState(false);

  // Si con la app abierta alguna petición recibe un 401, se vuelve al login
  useEffect(() => {
    setOnUnauthorized(() => router.replace('/auth/login'));
    return () => setOnUnauthorized(null);
  }, []);

  // Puerta de entrada: cualquier camino hacia las pestañas pasa por aquí
  useEffect(() => {
    getMe()
      .then(setUser)
      .catch(async () => {
        // Sin token (o rechazado, que authFetch ya borró) → login.
        // Si solo falló la red, el token sigue y se deja entrar.
        if (!(await getToken())) setLoggedOut(true);
        setUser(null);
      })
      .finally(() => setReady(true));
  }, []);

  if (!ready) return null;
  if (loggedOut) return <Redirect href="/auth/login" />;

  const isAdmin = user?.role === 'admin';

  return (
    <Tabs
      screenOptions={{
        headerShown: false,

        tabBarActiveTintColor: Colors.ink,
        tabBarInactiveTintColor: '#8A8D84',

        // Barra blanca a todo lo ancho; la pestaña activa lleva una pastilla lima (estilo Lima)
        tabBarStyle: {
          height: 80,
          backgroundColor: '#FFFFFF',
          borderTopWidth: 1,
          borderTopColor: '#EEF0E8',
          paddingTop: 8,
          paddingBottom: 12,
        },

        tabBarLabelStyle: {
          fontSize: 11,
          fontFamily: Fonts.semibold,
          marginTop: 2,
        },
      }}
    >
      <Tabs.Screen
        name="inicio"
        options={{
          title: 'Inicio',
          // En la web no hay podómetro, así que la pestaña Inicio solo existe en la app móvil
          href: Platform.OS === 'web' ? null : undefined,
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={House} color={String(color)} focused={focused} />
          ),
        }}
      />

      <Tabs.Screen
        name="calendar"
        options={{
          title: 'Calendario',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={CalendarDays} color={String(color)} focused={focused} />
          ),
        }}
      />

      <Tabs.Screen
        name="exercises"
        options={{
          title: 'Ejercicios',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Dumbbell} color={String(color)} focused={focused} />
          ),
        }}
      />

      <Tabs.Screen
        name="activity"
        options={{
          title: 'Actividad',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Activity} color={String(color)} focused={focused} />
          ),
        }}
      />

      <Tabs.Screen
        name="routines"
        options={{
          title: 'Rutinas',
          href: isAdmin ? '/(tabs)/routines' : null,

          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={Repeat} color={String(color)} focused={focused} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Perfil',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon Icon={User} color={String(color)} focused={focused} />
          ),
        }}
      />
    </Tabs>
  );
}
