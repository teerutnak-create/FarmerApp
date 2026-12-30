// ชุดไอคอนของแอป: ลายเส้นจาก Lucide ชุดเดียว เส้นหนาเท่ากัน และใช้สีเดียวกับข้อความ
// คีย์เป็นอีโมจิที่เขียนไว้ในข้อความของหน้าจอ (Typography แปลงให้เอง) · นำเข้าทีละไอคอนเพื่อไม่ให้แอปบวม
import { memo } from 'react';
import AlarmClockIcon from 'lucide-react-native/icons/alarm-clock';
import ArrowUpRightIcon from 'lucide-react-native/icons/arrow-up-right';
import AwardIcon from 'lucide-react-native/icons/award';
import BanIcon from 'lucide-react-native/icons/ban';
import BanknoteIcon from 'lucide-react-native/icons/banknote';
import BeanIcon from 'lucide-react-native/icons/bean';
import BellIcon from 'lucide-react-native/icons/bell';
import BotIcon from 'lucide-react-native/icons/bot';
import CakeIcon from 'lucide-react-native/icons/cake';
import CalendarDaysIcon from 'lucide-react-native/icons/calendar-days';
import CameraIcon from 'lucide-react-native/icons/camera';
import ChartColumnIcon from 'lucide-react-native/icons/chart-column';
import CircleIcon from 'lucide-react-native/icons/circle';
import CircleCheckIcon from 'lucide-react-native/icons/circle-check';
import CirclePlusIcon from 'lucide-react-native/icons/circle-plus';
import CircleXIcon from 'lucide-react-native/icons/circle-x';
import ClapperboardIcon from 'lucide-react-native/icons/clapperboard';
import ClipboardListIcon from 'lucide-react-native/icons/clipboard-list';
import ClockIcon from 'lucide-react-native/icons/clock';
import CloudRainIcon from 'lucide-react-native/icons/cloud-rain';
import CloudSunIcon from 'lucide-react-native/icons/cloud-sun';
import CoinsIcon from 'lucide-react-native/icons/coins';
import CompassIcon from 'lucide-react-native/icons/compass';
import CreditCardIcon from 'lucide-react-native/icons/credit-card';
import DropletsIcon from 'lucide-react-native/icons/droplets';
import EyeIcon from 'lucide-react-native/icons/eye';
import FileTextIcon from 'lucide-react-native/icons/file-text';
import FlaskConicalIcon from 'lucide-react-native/icons/flask-conical';
import GlobeIcon from 'lucide-react-native/icons/globe';
import GraduationCapIcon from 'lucide-react-native/icons/graduation-cap';
import HandshakeIcon from 'lucide-react-native/icons/handshake';
import HourglassIcon from 'lucide-react-native/icons/hourglass';
import HouseIcon from 'lucide-react-native/icons/house';
import IdCardIcon from 'lucide-react-native/icons/id-card';
import ImageIcon from 'lucide-react-native/icons/image';
import InboxIcon from 'lucide-react-native/icons/inbox';
import KeyRoundIcon from 'lucide-react-native/icons/key-round';
import LeafIcon from 'lucide-react-native/icons/leaf';
import LightbulbIcon from 'lucide-react-native/icons/lightbulb';
import LockIcon from 'lucide-react-native/icons/lock';
import LogOutIcon from 'lucide-react-native/icons/log-out';
import MapIcon from 'lucide-react-native/icons/map';
import MapPinIcon from 'lucide-react-native/icons/map-pin';
import MegaphoneIcon from 'lucide-react-native/icons/megaphone';
import MessageCircleIcon from 'lucide-react-native/icons/message-circle';
import MicIcon from 'lucide-react-native/icons/mic';
import MicroscopeIcon from 'lucide-react-native/icons/microscope';
import MoonIcon from 'lucide-react-native/icons/moon';
import NotebookPenIcon from 'lucide-react-native/icons/notebook-pen';
import PackageIcon from 'lucide-react-native/icons/package';
import PaperclipIcon from 'lucide-react-native/icons/paperclip';
import PartyPopperIcon from 'lucide-react-native/icons/party-popper';
import PauseIcon from 'lucide-react-native/icons/pause';
import PencilIcon from 'lucide-react-native/icons/pencil';
import PhoneIcon from 'lucide-react-native/icons/phone';
import PinIcon from 'lucide-react-native/icons/pin';
import PointerIcon from 'lucide-react-native/icons/pointer';
import PlayIcon from 'lucide-react-native/icons/play';
import ReceiptTextIcon from 'lucide-react-native/icons/receipt-text';
import RecycleIcon from 'lucide-react-native/icons/recycle';
import RefreshCwIcon from 'lucide-react-native/icons/refresh-cw';
import SatelliteIcon from 'lucide-react-native/icons/satellite';
import SatelliteDishIcon from 'lucide-react-native/icons/satellite-dish';
import SaveIcon from 'lucide-react-native/icons/save';
import ScaleIcon from 'lucide-react-native/icons/scale';
import ScrollTextIcon from 'lucide-react-native/icons/scroll-text';
import SearchIcon from 'lucide-react-native/icons/search';
import SendIcon from 'lucide-react-native/icons/send';
import SettingsIcon from 'lucide-react-native/icons/settings';
import ShieldCheckIcon from 'lucide-react-native/icons/shield-check';
import ShoppingBasketIcon from 'lucide-react-native/icons/shopping-basket';
import SmartphoneIcon from 'lucide-react-native/icons/smartphone';
import SproutIcon from 'lucide-react-native/icons/sprout';
import SquareIcon from 'lucide-react-native/icons/square';
import SquareCheckIcon from 'lucide-react-native/icons/square-check';
import SunIcon from 'lucide-react-native/icons/sun';
import TimerIcon from 'lucide-react-native/icons/timer';
import TractorIcon from 'lucide-react-native/icons/tractor';
import Trash2Icon from 'lucide-react-native/icons/trash-2';
import TrendingUpIcon from 'lucide-react-native/icons/trending-up';
import TriangleAlertIcon from 'lucide-react-native/icons/triangle-alert';
import Undo2Icon from 'lucide-react-native/icons/undo-2';
import UserRoundIcon from 'lucide-react-native/icons/user-round';
import UsersIcon from 'lucide-react-native/icons/users';
import VideoIcon from 'lucide-react-native/icons/video';
import Volume2Icon from 'lucide-react-native/icons/volume-2';
import VolumeXIcon from 'lucide-react-native/icons/volume-x';
import WheatIcon from 'lucide-react-native/icons/wheat';
import { useThemeMode } from './theme';

// สีที่มีความหมาย ใช้เฉพาะไอคอนบอกสถานะ
const STATUS = {
  light: { ok: '#176239', warn: '#7a4a00', danger: '#a01c1c', none: '#839188' },
  dark: { ok: '#7fd1a5', warn: '#f0c069', danger: '#f2a29c', none: '#8fa398' },
};

// ชื่อ: [ไอคอน, สถานะ, ทึบ]
const ICONS = {
  '🌾': [WheatIcon],
  '🫘': [BeanIcon],
  '🌱': [SproutIcon],
  '🌿': [LeafIcon],
  '📝': [NotebookPenIcon],
  '📷': [CameraIcon],
  '🤖': [BotIcon],
  '🗺': [MapIcon],
  '📦': [PackageIcon],
  '🗓': [CalendarDaysIcon],
  '📅': [CalendarDaysIcon],
  '📊': [ChartColumnIcon],
  '👤': [UserRoundIcon],
  '👨‍🌾': [UserRoundIcon],
  '🧑‍🌾': [UserRoundIcon],
  '👥': [UsersIcon],
  '🔍': [SearchIcon],
  '🚪': [LogOutIcon],
  '📍': [MapPinIcon],
  '💧': [DropletsIcon],
  '💾': [SaveIcon],
  '🎥': [VideoIcon],
  '🎬': [ClapperboardIcon],
  '⏱': [TimerIcon],
  '🕒': [ClockIcon],
  '⏰': [AlarmClockIcon],
  '⏳': [HourglassIcon],
  '▶': [PlayIcon],
  '⏸': [PauseIcon],
  '⏹': [SquareIcon],
  '🗑': [Trash2Icon],
  '➕': [CirclePlusIcon],
  '🎙': [MicIcon],
  '💰': [CoinsIcon],
  '💵': [BanknoteIcon],
  '🌤': [CloudSunIcon],
  '⛅': [CloudSunIcon],
  '🌦': [CloudSunIcon],
  '☀': [SunIcon],
  '🌙': [MoonIcon],
  '🌧': [CloudRainIcon],
  '📣': [MegaphoneIcon],
  '🧪': [FlaskConicalIcon],
  '🏠': [HouseIcon],
  '💬': [MessageCircleIcon],
  '🔔': [BellIcon],
  '📈': [TrendingUpIcon],
  '⚙': [SettingsIcon],
  '🛡': [ShieldCheckIcon],
  '🎂': [CakeIcon],
  '🏞': [ImageIcon],
  '🖼': [ImageIcon],
  '📋': [ClipboardListIcon],
  '🔬': [MicroscopeIcon],
  '📡': [SatelliteDishIcon],
  '🛰': [SatelliteIcon],
  '📄': [FileTextIcon],
  '📑': [FileTextIcon],
  '🔄': [RefreshCwIcon],
  '✏': [PencilIcon],
  '👁': [EyeIcon],
  '🏅': [AwardIcon],
  '🌐': [GlobeIcon],
  '📌': [PinIcon],
  '💡': [LightbulbIcon],
  '🔊': [Volume2Icon],
  '🔇': [VolumeXIcon],
  '🤝': [HandshakeIcon],
  '🧾': [ReceiptTextIcon],
  '📜': [ScrollTextIcon],
  '🪪': [IdCardIcon],
  '📨': [SendIcon],
  '☑': [SquareCheckIcon],
  '📎': [PaperclipIcon],
  '🔒': [LockIcon],
  '🔑': [KeyRoundIcon],
  '💳': [CreditCardIcon],
  '🚜': [TractorIcon],
  '👉': [PointerIcon],
  '🎓': [GraduationCapIcon],
  '↗': [ArrowUpRightIcon],
  '♻': [RecycleIcon],
  '📥': [InboxIcon],
  '📞': [PhoneIcon],
  '⚖': [ScaleIcon],
  '🧭': [CompassIcon],
  '🧺': [ShoppingBasketIcon],
  '↩': [Undo2Icon],
  '🎉': [PartyPopperIcon],
  '📱': [SmartphoneIcon],
  '⚠': [TriangleAlertIcon, 'warn'],
  '🚨': [TriangleAlertIcon, 'danger'],
  '✅': [CircleCheckIcon, 'ok'],
  '❌': [CircleXIcon, 'danger'],
  '⛔': [BanIcon, 'danger'],
  '🔴': [CircleIcon, 'danger', true],
  '🟡': [CircleIcon, 'warn', true],
  '🟢': [CircleIcon, 'ok', true],
  '⚪': [CircleIcon, 'none', true],
};

export const ICON_NAMES = Object.keys(ICONS);

function AppIcon({ name, size = 24, color = '#1d6b4e' }) {
  const mode = useThemeMode();
  const entry = ICONS[name.replace(/\uFE0F/g, '')];
  if (!entry) return null;
  const [Icon, status, solid] = entry;
  // บนปุ่มสีเข้ม (ตัวอักษรขาว) ไอคอนสถานะใช้สีขาวตามข้อความ
  const onDark = /^#f{3}(f{3})?$/i.test(color);
  const tone = status && !onDark ? STATUS[mode === 'dark' ? 'dark' : 'light'][status] : color;
  return <Icon size={size} color={tone} strokeWidth={1.75} fill={solid ? tone : 'none'} />;
}

export default memo(AppIcon);
