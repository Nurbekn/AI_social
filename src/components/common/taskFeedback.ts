import { ApiError } from '../../services/apiClient';

const statuses: Record<string, string> = {
  QUEUED: 'Navbatda', WAITING_DEPENDENCY: 'Oldingi bosqich kutilmoqda',
  RUNNING: 'Bajarilmoqda', COMPLETED: 'Tayyor', FAILED: 'Bajarilmadi',
  DEFERRED: 'Kechiktirildi (vaqtincha xato)', INTERRUPTED: 'Uzilib qoldi', CANCELLED: 'Bekor qilindi',
  PAUSED: 'Pauzada', WAITING_APPROVAL: 'Tasdiq kutilmoqda', PENDING: 'Kutilmoqda',
  READY: 'Tayyor', BLOCKED: 'E’tibor kerak',
};
export const taskStatus = (value: string) => statuses[value] ?? value;

export function taskMessage(value: string) {
  if (/emergency stop/i.test(value)) return 'Favqulodda to‘xtatish yoqilgan. Holatni Sozlamalar → Tizim bo‘limida tekshiring.';
  if (/scheduler is disabled|scheduler.*off/i.test(value)) return 'Vazifalarni avtomatik bajarish o‘chiq. Avtomatlashtirish sozlamalarini tekshiring.';
  if (/HTTP_429|rate.limit|quota|budget exhausted/i.test(value)) return 'AI so‘rovlari limiti vaqtincha yetarli emas. Sozlamalarda limitni yoki keyingi urinish vaqtini tekshiring.';
  if (/HTTP_503|provider unavailable/i.test(value)) return 'AI xizmati vaqtincha javob bermayapti. Birozdan keyin qayta urinib ko‘ring.';
  if (/invalid .*JSON|invalid response/i.test(value)) return 'AI javobi kerakli shaklda kelmadi. Vazifani qayta urinib ko‘ring yoki topshiriqni aniqlashtiring.';
  if (/dependency requires review/i.test(value)) return 'Oldingi vazifa tekshiruv kutmoqda. Avval uning natijasini ko‘rib chiqing.';
  if (/Processed \d+%/.test(value)) return 'Ishlov berildi · ' + value.match(/\d+%/)?.[0];
  return value;
}

export function apiFeedback(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return 'Amal uchun ruxsat yetarli emas. Ulanish va ruxsatlarni Sozlamalarda tekshiring.';
    if (error.status === 409) return 'Ma’lumot serverda o‘zgargan. Saqlashdan oldin joriy nusxani tekshiring.';
    if (error.status === 429) return taskMessage('quota');
    if (error.status === 503) {
      const message = taskMessage(error.message);
      return message === error.message ? taskMessage('provider unavailable') : message;
    }
  }
  return fallback;
}
