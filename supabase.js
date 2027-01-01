import 'url-polyfill';
import { createClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

// แก้ไขให้เหลือเฉพาะ Project Domain หลัก (ห้ามมี /rest/v1/ ต่อท้าย)
const SUPABASE_URL = 'https://rymgsrvsziaijrnafvyx.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_R1mQbFjN9ZTyFQ7zfhGLVA_QYt7UEuK';

// ใช้สร้างบัญชีให้คนอื่นโดยไม่เปลี่ยนบัญชีที่กำลังล็อกอินอยู่ (ไม่เก็บ session)
export const createIsolatedAuthClient = () =>
  createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { storageKey: 'farmerapp-isolated', autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});