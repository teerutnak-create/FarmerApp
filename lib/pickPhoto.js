// เลือก/ถ่ายรูปหลักฐาน แล้วย่อให้เล็กก่อนเก็บ (ต้นแบบเก็บรูปในเครื่อง พื้นที่จำกัด)
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';

const MAX_SIDE = 720;

// บนเว็บ: ย่อด้วย canvas เป็น JPEG ด้านยาวไม่เกิน 720px (ราว 50–120 KB)
const shrinkOnWeb = (uri) =>
  new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = () => resolve(uri);
    img.src = uri;
  });

export const pickPhoto = async ({ camera = false } = {}) => {
  const permission = camera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) throw new Error('กรุณาอนุญาตให้แอปเข้าถึงกล้องหรือรูปภาพ');
  const options = { mediaTypes: ['images'], quality: 0.5, base64: Platform.OS !== 'web' };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const uri = Platform.OS === 'web' ? await shrinkOnWeb(asset.uri) : asset.uri;
  // dataUrl = ตัวรูปสำหรับส่งให้ผู้ช่วย AI (บนเว็บ uri เป็น data URL อยู่แล้ว)
  const dataUrl = asset.base64 ? `data:${asset.mimeType || 'image/jpeg'};base64,${asset.base64}` : uri;
  return { uri, dataUrl, takenAt: new Date().toISOString() };
};

// พิกัดปัจจุบัน ใช้เป็นหลักฐานการลงพื้นที่
export const currentGps = async () => {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('กรุณาอนุญาตให้แอปเข้าถึงตำแหน่ง (GPS)');
  const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    accuracy: position.coords.accuracy,
    at: new Date().toISOString(),
  };
};
