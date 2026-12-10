// اتصال به بازارگاه‌ها. هر پلتفرم یک «آداپتر» است؛ مشخصات API را حتماً با مستندات رسمی هر پلتفرم تطبیق بدهید.
export const PLATFORMS = { torob: 'ترب', digikala: 'دیجی‌کالا', snappmarket: 'اسنپ‌مارکت', basalam: 'باسلام' };

const base = (s) => (s.siteUrl || process.env.SITE_URL || '').replace(/\/$/, '');
const imgUrl = (s, i) => (!i ? '' : i.startsWith('http') ? i : `${base(s)}/api/image/${i}`);

export function normalize(p, s) {
  return {
    id: String(p._id), sku: p.sku || String(p._id), title: p.title, brand: p.brand, category: p.category,
    description: p.description, price: p.price, oldPrice: p.oldPrice, stock: p.stock, weight: p.weight || 500,
    specs: p.specs || [], images: (p.images || []).map((i) => imgUrl(s, i)), url: `${base(s)}/product/${p._id}`,
  };
}

// ترب: خودش فید شما را می‌خواند (Pull). فقط محصولاتی که status=live دارند در فید می‌آیند.
export function torobFeed(list, total, s, page, size) {
  return {
    count: total, max_pages: Math.ceil(total / size),
    products: list.map((p) => ({
      title: p.title, subtitle: p.brand || '', page_unique: String(p._id),
      current_price: p.price, old_price: p.oldPrice || 0,
      availability: p.stock > 0 ? 'instock' : 'outofstock', category_name: p.category || '',
      image_link: imgUrl(s, p.images?.[0]), page_url: `${base(s)}/product/${p._id}`,
      short_desc: (p.description || '').slice(0, 300),
      spec: Object.fromEntries((p.specs || []).map((x) => [x.k, x.v])),
      date_added: p.createdAt, date_updated: p.updatedAt || p.createdAt, guarantee: '',
    })),
  };
}

const BASALAM = 'https://openapi.basalam.com';
const IMAGE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

async function send(url, token, method, payload) {
  const multipart = payload instanceof FormData;
  const response = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(multipart ? {} : { 'Content-Type': 'application/json' }) },
    body: multipart ? payload : JSON.stringify(payload),
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`سرویس مقصد خطای HTTP ${response.status} برگرداند`);
  if (!data) throw new Error('پاسخ JSON معتبر از سرویس مقصد دریافت نشد');
  return data;
}

async function basalamPhoto(source, token, loadImage) {
  const image = await loadImage(source);
  const extension = IMAGE_TYPES[image?.type];
  if (!extension) throw new Error('برای باسلام تصویر JPEG، PNG یا WebP را از پنل بارگذاری کنید');
  const form = new FormData();
  form.set('file_type', 'product.photo');
  form.set('file', new Blob([image.data.buffer], { type: image.type }), `product.${extension}`);
  const result = await send(`${BASALAM}/v1/files`, token, 'POST', form);
  if (!Number.isSafeInteger(result.id) || result.id <= 0) throw new Error('شناسه تصویر از باسلام دریافت نشد');
  return result.id;
}

export async function publish(platform, p, s, loadImage) {
  if (platform === 'torob') return { status: 'live', message: 'در فید ترب قرار گرفت' };
  const n = normalize(p, s);
  const existing = p.listings?.[platform]?.externalId;
  if (platform === 'basalam') {
    const c = s.marketplaces?.basalam || {};
    const token = process.env.BASALAM_TOKEN || c.token;
    const vendor = Number(c.vendorId);
    const category = Number(p.basalamCategoryId || c.categoryId);
    const days = Number(c.preparationDays ?? 2);
    if (!token || !Number.isSafeInteger(vendor) || vendor < 1 || !Number.isSafeInteger(category) || category < 1 ||
        !Number.isSafeInteger(days) || days < 0) throw new Error('توکن، شناسه غرفه و دسته و زمان آماده‌سازی باسلام را بررسی کنید');
    if (!p.images?.length) throw new Error('باسلام به تصویر محصول نیاز دارد');
    const [photo, ...photos] = await Promise.all(p.images.map((image) => basalamPhoto(image, token, loadImage)));
    const specs = n.specs.map(({ k, v }) => `${k}: ${v}`);
    const data = await send(existing ? `${BASALAM}/v1/products/${encodeURIComponent(existing)}` : `${BASALAM}/v1/vendors/${vendor}/products`, token, existing ? 'PATCH' : 'POST', {
      name: n.title, description: [n.description, n.brand, ...specs].filter(Boolean).join('\n'), category_id: category,
      primary_price: n.price * 10, stock: n.stock, sku: n.sku, weight: n.weight, package_weight: n.weight,
      preparation_days: days, status: p.active ? 2976 : 3790, photo, photos,
    });
    if (!Number.isSafeInteger(data.id) || data.id <= 0) throw new Error('شناسه محصول از باسلام دریافت نشد');
    return { status: 'sent', externalId: String(data.id), message: 'باسلام اطلاعات را دریافت کرد' };
  }

  // A merchant-authorized bridge maps this stable payload to the partner's contract.
  const endpoint = process.env[`${platform.toUpperCase()}_BRIDGE_URL`];
  const token = process.env[`${platform.toUpperCase()}_BRIDGE_TOKEN`];
  if (!endpoint || !token) throw new Error('رابط API فروشنده برای این بازارگاه تنظیم نشده است');
  const url = new URL(endpoint);
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('آدرس رابط باید HTTPS باشد');
  const result = await send(url, token, 'POST', { ...n, active: p.active, currency: 'IRT', externalId: existing || null });
  if (result.ok !== true || !['string', 'number'].includes(typeof result.externalId) || !String(result.externalId).trim()) {
    throw new Error('رابط بازارگاه ارسال را با شناسه محصول تأیید نکرد');
  }
  return { status: 'sent', externalId: String(result.externalId), message: 'رابط بازارگاه اطلاعات را دریافت کرد' };
}

// خروجی CSV برای آپلود دستی/گروهی در پنل فروشندگان (دیجی‌کالا، اسنپ‌مارکت، باسلام)
export function csv(list, s) {
  const q = (value) => {
    const v = typeof value === 'string' && /^[\s]*[=+@-]/.test(value) ? "'" + value : value;
    return `"${String(v ?? '').replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
  };
  const head = ['عنوان', 'کد کالا', 'برند', 'دسته', 'قیمت (تومان)', 'قیمت قبل', 'موجودی', 'وزن (گرم)', 'توضیحات', 'تصویر ۱', 'تصویر ۲', 'تصویر ۳'];
  const rows = list.map((p) => { const n = normalize(p, s); return [n.title, n.sku, n.brand, n.category, n.price, n.oldPrice, n.stock, n.weight, n.description, ...[0, 1, 2].map((i) => n.images[i] || '')].map(q).join(','); });
  return '\uFEFF' + [head.map(q).join(','), ...rows].join('\r\n');
}
