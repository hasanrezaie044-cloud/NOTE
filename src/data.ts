import type { Note, NoteColor } from './types';

export const COLORS: NoteColor[] = [
  { id: 'butter', name: 'زرد کره‌ای', soft: '#fff3c4', deep: '#ffd84d', ink: '#3d2f00' },
  { id: 'mint', name: 'نعنایی', soft: '#d9f6e6', deep: '#5ed3a3', ink: '#063324' },
  { id: 'peach', name: 'هلویی', soft: '#ffe7d6', deep: '#ff9d6b', ink: '#4a1e05' },
  { id: 'sky', name: 'آسمانی', soft: '#ddeeff', deep: '#6bb8ff', ink: '#073257' },
  { id: 'lavender', name: 'یاسی', soft: '#ece5ff', deep: '#a58bff', ink: '#2b1470' },
  { id: 'rose', name: 'رز صورتی', soft: '#ffe3ec', deep: '#ff8fab', ink: '#5c0f28' },
  { id: 'sage', name: 'مریم‌گلی', soft: '#e4eed3', deep: '#93b96b', ink: '#1e330c' },
  { id: 'paper', name: 'سفید کاغذی', soft: '#ffffff', deep: '#22201c', ink: '#ffffff' },
];

export function colorOf(id: string): NoteColor {
  return COLORS.find((c) => c.id === id) ?? COLORS[0];
}

export interface AppTheme {
  id: string;
  name: string;
  /** CSS background used for the picker tile preview */
  preview: string;
  dark?: boolean;
}

export const THEMES: AppTheme[] = [
  { id: 'cream', name: 'کرم کاغذی', preview: 'linear-gradient(135deg,#faf5ea,#f3ead6)' },
  { id: 'white', name: 'سفید مینیمال', preview: '#ffffff' },
  { id: 'peach', name: 'هلویی غروب', preview: 'linear-gradient(135deg,#ffe9d6,#ffd6e0)' },
  { id: 'sky', name: 'آسمانی', preview: 'linear-gradient(135deg,#e3f2ff,#c3e2ff)' },
  { id: 'mint', name: 'نعنایی', preview: 'linear-gradient(135deg,#e2f7ec,#bfe9d5)' },
  { id: 'lavender', name: 'یاسی', preview: 'linear-gradient(135deg,#efeaff,#d9c8ff)' },
  { id: 'lined', name: 'خط‌دار دفترچه', preview: 'repeating-linear-gradient(180deg,#fffdf7 0 9px,#e9e1cd 9px 10px)' },
  { id: 'dark', name: 'تیره مدرن', preview: 'linear-gradient(135deg,#2b2822,#12110f)', dark: true },
];

const now = Date.now();
const day = 24 * 60 * 60 * 1000;

export const SEED_NOTES: Note[] = [
  {
    id: 'seed-1',
    title: 'ایده‌های امروز',
    color: 'butter',
    pinned: true,
    createdAt: now - 2 * day,
    updatedAt: now - 2 * day,
    attachments: [],
    body: 'یک دفترچه‌ی ساده که توی موبایل باز می‌شود و سریع می‌نویسم.\n\n— برای هر ایده یک صفحه‌ی جدا\n— رنگ هر دفترچه را خودم انتخاب کنم\n— عکس و فایل ضمیمه کنم\n— آخرش خروجی PDF بگیرم و بفرستم\n\nسعی کنم هر روز فقط پنج دقیقه بنویسم؛ کم‌کم تبدیل به عادت می‌شود.',
  },
  {
    id: 'seed-2',
    title: 'لیست خرید هفته',
    color: 'mint',
    pinned: false,
    createdAt: now - day,
    updatedAt: now - day + 3600_000,
    attachments: [],
    body: 'قهوه و دانه‌ی تازه\nشیر و ماست یونانی\nتخم‌مرغ، آووکادو، لیمو\nنان تست و کره‌ی بادام‌زمینی\nگلدان کوچک برای میز کار\n\nیادم باشد قبل از رفتن، لیست را با خروجی متن ذخیره کنم.',
  },
  {
    id: 'seed-3',
    title: 'برنامه‌ی مطالعه',
    color: 'sky',
    pinned: false,
    createdAt: now - 5 * 3600_000,
    updatedAt: now - 5 * 3600_000,
    attachments: [],
    body: 'جلسه‌ی یک: مرور نکته‌های دیروز، فقط ۱۵ دقیقه.\nجلسه‌ی دو: فصل جدید + خلاصه‌نویسی با دست.\nجلسه‌ی سه: تست و علامت‌گذاری اشتباه‌ها.\n\nآخر هفته: از هر فصل یک خروجی PDF بگیرم برای مرور سریع.',
  },
  {
    id: 'seed-4',
    title: 'سفر بعدی',
    color: 'rose',
    pinned: false,
    createdAt: now - 3 * day,
    updatedAt: now - 3 * day + 7200_000,
    attachments: [],
    body: 'مقصدهای احتمالی: شیراز، اصفهان یا یک شهر ساحلی.\n\nبودجه‌ی تقریبی، محل اقامت، و جاهایی که حتماً باید ببینم را اینجا یادداشت می‌کنم. عکس‌های مسیر را هم به همین یادداشت ضمیمه می‌کنم.',
  },
];
