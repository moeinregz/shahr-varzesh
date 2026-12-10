const T = 'sv_token';
export const getToken = () => localStorage.getItem(T);
export const setToken = (t) => (t ? localStorage.setItem(T, t) : localStorage.removeItem(T));

export async function api(path, { method = 'GET', body, auth, raw } = {}) {
  const r = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + getToken() } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401 && auth && !path.endsWith('/login')) { setToken(null); location.href = '/admin/login'; }
  if (raw && r.ok) return r;
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'خطایی رخ داد');
  return d;
}
export const adm = (p, o) => api('/admin' + p, { ...o, auth: true });
export const fmt = (n) => Number(n || 0).toLocaleString('fa-IR') + ' تومان';
export const img = (i) => (!i ? '' : i.startsWith('http') ? i : '/api/image/' + i);

export function compress(file, max = 1000) {
  return new Promise((ok, no) => {
    const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => {
      const r = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas');
      c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      ok(c.toDataURL('image/webp', 0.82));
    };
    im.onerror = no; im.src = u;
  });
}
export const STATUS = { pending: 'در انتظار بررسی', processing: 'در حال آماده‌سازی', shipped: 'ارسال شد', delivered: 'تحویل داده شد', canceled: 'لغو شده' };
