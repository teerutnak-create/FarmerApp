// บัญชีทดลอง: บทบาทที่ถูกมอบ/ถอนในเครื่องนี้ (แทนการเขียนตาราง profiles)
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'demo_staff_roles_v1';

const readAll = async () => {
  try {
    const parsed = JSON.parse((await AsyncStorage.getItem(KEY)) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const withDemoRole = async (user) => {
  const saved = (await readAll())[user?.id];
  return saved ? { ...user, role: saved.role, committeeStatus: saved.committeeStatus } : user;
};

export const saveDemoRole = async (id, { role, committeeStatus }) => {
  await AsyncStorage.setItem(KEY, JSON.stringify({ ...(await readAll()), [id]: { role, committeeStatus } }));
};
