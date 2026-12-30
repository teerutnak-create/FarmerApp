// หัวจอของแท็บ (เครือข่าย แจ้งเตือน ราคา/ข่าว บัญชี ฯลฯ) ใช้หัวจอทุ่งนาเดียวกับหน้าอื่น
import FarmHeader from './FarmHeader';

export default function TabHeader({ title, subtitle, right, art = 'rice' }) {
  return <FarmHeader title={title} subtitle={subtitle} right={right} art={art} />;
}
