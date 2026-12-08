// Elegir una foto, un vídeo o un documento para mandarlo por el chat (en el móvil y en la web).
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as DocumentPicker from 'expo-document-picker';
import { PickedFile } from '../../services/api';
import { notify } from '../../services/ui';

export type Picked = PickedFile & { kind: 'image' | 'video' | 'audio' | 'file'; size?: number; previewUri?: string };

const extOf = (mime: string, fallback: string) => {
  const m = mime.split('/')[1]?.split(';')[0] ?? '';
  return ({ jpeg: 'jpg', quicktime: 'mov', 'x-m4a': 'm4a', mp4: 'mp4' } as Record<string, string>)[m] || m || fallback;
};

function fromImagePicker(a: ImagePicker.ImagePickerAsset): Picked {
  const isVideo = a.type === 'video' || (a.mimeType ?? '').startsWith('video/');
  const type = a.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
  const name = a.fileName || `${isVideo ? 'video' : 'foto'}-${Date.now()}.${extOf(type, isVideo ? 'mp4' : 'jpg')}`;
  return {
    kind: isVideo ? 'video' : 'image', uri: a.uri, name, type, size: a.fileSize ?? a.file?.size,
    blob: Platform.OS === 'web' ? (a.file ?? null) : null, previewUri: a.uri,
  };
}

const OPTS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images', 'videos'],
  quality: 0.7,              // las fotos se comprimen un poco: se envían más rápido
  videoMaxDuration: 120,
  allowsEditing: false,
};

export async function pickFromGallery(): Promise<Picked | null> {
  if (Platform.OS !== 'web') {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      notify('Sin permiso', 'Para enviar fotos, permite el acceso a tus fotos en los ajustes del móvil.');
      return null;
    }
  }
  const r = await ImagePicker.launchImageLibraryAsync(OPTS);
  return r.canceled || !r.assets?.length ? null : fromImagePicker(r.assets[0]);
}

export async function takeWithCamera(): Promise<Picked | null> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status !== 'granted') {
    notify('Sin permiso', 'Para hacer fotos, permite el acceso a la cámara en los ajustes del móvil.');
    return null;
  }
  const r = await ImagePicker.launchCameraAsync(OPTS);
  return r.canceled || !r.assets?.length ? null : fromImagePicker(r.assets[0]);
}

export async function pickDocument(): Promise<Picked | null> {
  const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets?.length) return null;
  const a = r.assets[0];
  const type = a.mimeType || 'application/octet-stream';
  const kind = type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'audio' : 'file';
  return {
    kind, uri: a.uri, name: a.name || 'archivo', type, size: a.size ?? a.file?.size,
    blob: Platform.OS === 'web' ? (a.file ?? null) : null,
    previewUri: kind === 'image' ? a.uri : undefined,
  };
}
