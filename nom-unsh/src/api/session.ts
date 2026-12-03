import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export async function readKey(key: string) {
  return Platform.OS === 'web'
    ? localStorage.getItem(key)
    : SecureStore.getItemAsync(key);
}
export async function writeKey(key: string, value: string) {
  if (Platform.OS === 'web') localStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value);
}

export async function removeKey(key: string) {
  if (Platform.OS === 'web') localStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key);
}
