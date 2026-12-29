// จุดเดียวสำหรับล็อกอิน/สมัคร/ออกจากระบบ
// - บัญชีทดลอง (data/users.js) ยังเก็บในเครื่องเหมือนเดิม เพื่อใช้สาธิตกับข้อมูลตัวอย่าง
// - บัญชีจริงใช้ Supabase Auth + ตาราง profiles (ใช้ได้ทุกเครื่อง)
import { USERS } from '../data/users';
import {
  normalizeLoginIdentifier,
  restoreSessionUser,
  signIn as signInSupabase,
  signOut as signOutSupabase,
  signUp as signUpSupabase,
} from './authService';
import { hasLocalAccount, restoreLocalSession, signIn as signInLocal, signOutLocal } from './localAuthService';

const findDemoUser = (login, password) => {
  const identifier = normalizeLoginIdentifier(login);
  return USERS.find((user) => user.login.toLowerCase() === identifier && user.pin === password) || null;
};

const isDemoLogin = (login) => {
  const identifier = normalizeLoginIdentifier(login);
  return USERS.some((user) => user.login.toLowerCase() === identifier);
};

// แปลงข้อความ error จาก Supabase ให้เป็นภาษาไทยที่ผู้ใช้เข้าใจ
const toThaiError = (error, fallback) => {
  const message = String(error?.message || '');
  const code = String(error?.code || '');
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(message)) {
    return new Error('เบอร์โทร/รหัสเจ้าหน้าที่ หรือรหัสผ่านไม่ถูกต้อง');
  }
  if (code === 'user_already_exists' || /already registered|already exists/i.test(message)) {
    return new Error('เบอร์โทรนี้สมัครไว้แล้ว ลองเข้าสู่ระบบแทน');
  }
  if (code === 'weak_password' || /password should be/i.test(message)) {
    return new Error('รหัสผ่านต้องมีอย่างน้อย 6 หลัก');
  }
  if (/database error saving new user/i.test(message)) {
    return new Error('บันทึกบัญชีไม่สำเร็จ รหัสเกษตรกรหรือเบอร์โทรนี้อาจมีผู้ใช้แล้ว');
  }
  if (/rate limit|too many/i.test(message)) {
    return new Error('ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่');
  }
  if (/failed to fetch|network/i.test(message)) {
    return new Error('เชื่อมต่ออินเทอร์เน็ตไม่ได้ กรุณาลองใหม่');
  }
  return new Error(message || fallback);
};

export const signIn = async (login, password) => {
  // บัญชีทดลอง หรือบัญชีผู้สมัครที่เจ้าหน้าที่สร้างให้ในเครื่องนี้ (ต้นแบบ)
  if (findDemoUser(login, password) || (await hasLocalAccount(login))) {
    // บัญชีทดลอง: ออกจากบัญชี Supabase ที่อาจค้างอยู่ก่อน แล้วใช้เซสชันในเครื่อง
    await signOutSupabase().catch((error) => console.warn('Clearing Supabase session failed:', error));
    return signInLocal(login, password);
  }
  try {
    const user = await signInSupabase(login, password);
    await signOutLocal();
    return user;
  } catch (error) {
    throw toThaiError(error, 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองอีกครั้ง');
  }
};

// เลือกบทบาทตอนสมัครได้: เกษตรกร · เจ้าหน้าที่ ICS (ใช้ได้ทันที) · กรรมการวิสาหกิจ (รอกรรมการคนเดิมอนุมัติ)
export const signUp = async ({ name, phone, dob, password, role, farmerCode }) => {
  if (isDemoLogin(phone)) {
    throw new Error('เบอร์โทร/รหัสนี้เป็นบัญชีทดลองและไม่สามารถสมัครซ้ำได้');
  }
  try {
    const user = await signUpSupabase({ name, phone, dob, password, role, farmerCode });
    await signOutLocal();
    return user;
  } catch (error) {
    throw toThaiError(error, 'สมัครสมาชิกไม่สำเร็จ กรุณาลองอีกครั้ง');
  }
};

// เปิดแอปใหม่: ใช้เซสชันบัญชีทดลองในเครื่องก่อน ถ้าไม่มีค่อยดูเซสชัน Supabase
export const restoreSession = async () => {
  const local = await restoreLocalSession().catch((error) => {
    console.warn('Ignoring invalid local session:', error);
    return null;
  });
  if (local?.isDemo) return local;
  // เซสชันบัญชีในเครื่องแบบเก่า (ก่อนย้ายไป Supabase) ใช้ต่อไม่ได้แล้ว
  if (local) await signOutLocal();
  return restoreSessionUser();
};

export const signOut = async () => {
  await signOutLocal();
  await signOutSupabase();
};
