// Abu Tair icon set — hand-drawn on a 24px grid, 1.75 stroke, round caps.
// Motifs: olive (زيتون), the Gazan arch (قنطرة), tatreez diamonds (تطريز).
// Source of truth: this file -> assets/icons/*.svg (and later React Native components).
import {writeFileSync} from 'node:fs';
const leaf=(x1,y1,x2,y2,b=0.38)=>{ // olive leaf: a lens between two points
  const mx=(x1+x2)/2,my=(y1+y2)/2,dx=x2-x1,dy=y2-y1,nx=-dy*b,ny=dx*b;
  const f=n=>+n.toFixed(2);
  return `<path d="M${f(x1)} ${f(y1)}Q${f(mx+nx)} ${f(my+ny)} ${f(x2)} ${f(y2)}Q${f(mx-nx)} ${f(my-ny)} ${f(x1)} ${f(y1)}Z"/>`;};
const dot=(x,y,r=1)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor" stroke="none"/>`;
export const icons={
  // ---- tabs ----
  home:      {ar:'الرئيسية', ctx:'تبويب', d:`<path d="M3 21h18"/><path d="M5 21V11a7 7 0 0 1 14 0v10" data-fill/><path d="M10 21v-4.5a2 2 0 0 1 4 0V21"/><path d="M12 .9l1 1.2-1 1.2-1-1.2z"/>`},
  chats:     {ar:'المحادثات', ctx:'تبويب', d:`<path d="M14 3.5H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h1v3.2l3.6-3.2H14a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2z" data-fill/><path d="M18.5 8.5h.5a2 2 0 0 1 2 2V16a2 2 0 0 1-2 2h-1v2.8L14.8 18H12a2 2 0 0 1-1.8-1.1"/>${dot(6.8,8.5,.95)}${dot(9.5,8.5,.95)}${dot(12.2,8.5,.95)}`},
  family:    {ar:'العائلة', ctx:'تبويب — شجرة زيتون', d:`<path d="M12 21v-8.5"/><path d="M12 15.5c-1.6-.4-3-1.5-3.8-3.3"/><path d="M12 13c1.5-.5 2.7-1.6 3.4-3.2"/><path d="M12 12.5V7"/><path d="M8.5 21h7"/>${leaf(8.2,12.2,4.2,10.2)}${leaf(15.4,9.8,19.6,8.4)}${leaf(12,7,10.2,2.6)}${leaf(12,7,14.6,3.4)}`},
  household: {ar:'أسرتي', ctx:'تبويب', d:`<path d="M3 11l9-7 9 7"/><path d="M5 9.5V20h14V9.5" data-fill/><circle cx="10" cy="11.6" r="1.6"/><path d="M7.4 20v-2.2a2.6 2.6 0 0 1 5.2 0V20"/><circle cx="15.4" cy="13.6" r="1.2"/><path d="M13.6 20v-1.2a1.8 1.8 0 0 1 3.6 0V20"/>`},
  census:    {ar:'الإدارة / الحصر', ctx:'تبويب — سجل بعلامات العد', d:`<path d="M6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5v-15A2.5 2.5 0 0 1 6.5 3z" data-fill/><path d="M4 20.5A2.5 2.5 0 0 1 6.5 18H19v3H6.5"/><path d="M8.5 7v5M10.8 7v5M13.1 7v5M15.4 7v5"/><path d="M7.4 11.4l9.2-3.8"/>`},
  // ---- people & status (always shown with a word) ----
  orphan:    {ar:'يتيم', ctx:'شارة — طفل تحت قنطرة رعاية', d:`<path d="M4.5 21V11a7.5 7.5 0 0 1 15 0v10"/><circle cx="12" cy="12" r="2"/><path d="M8.8 21v-1.5a3.2 3.2 0 0 1 6.4 0V21"/>`},
  widow:     {ar:'أرملة', ctx:'شارة', d:`<path d="M12 3.5a4.2 4.2 0 0 0-4.2 4.2v2.6c0 2.3 1.9 4.2 4.2 4.2s4.2-1.9 4.2-4.2V7.7A4.2 4.2 0 0 0 12 3.5z"/><path d="M9.6 9.2c.6.8 1.4 1.2 2.4 1.2s1.8-.4 2.4-1.2"/><path d="M5.5 21v-1.8c0-2.4 1.6-4.3 3.9-4.9M18.5 21v-1.8c0-2.4-1.6-4.3-3.9-4.9"/>`},
  martyr:    {ar:'شهيد', ctx:'شارة — غصن زيتون', d:`<path d="M12 21.5c0-6 .4-11.5 1.6-17"/>${leaf(12.2,16.5,7.6,14.4)}${leaf(12.6,12,17,10.4)}${leaf(12.9,8.6,8.9,6.2)}${leaf(13.5,5,16.8,2.6)}`},
  deceased:  {ar:'متوفى / وفاة', ctx:'شارة — شريطة حداد', d:`<path d="M8.4 21.2l5.9-12.4A3.4 3.4 0 0 0 12 3a3.4 3.4 0 0 0-2.3 5.8l5.9 12.4"/>`},
  provider:  {ar:'المعيل', ctx:'شارة — راشد يحتضن صغيرًا', d:`<circle cx="8.5" cy="5.5" r="2.2"/><path d="M4.5 21v-6.5a4 4 0 0 1 7.5-1.9"/><path d="M11.6 14.6l2.4 1.4"/><circle cx="16.5" cy="11.3" r="1.6"/><path d="M13.8 21v-1.8a2.7 2.7 0 0 1 5.4 0V21"/>`},
  sponsored: {ar:'مكفول', ctx:'شارة — كف تحمل قلبًا', d:`<path d="M2.5 14.5h3l3.8 3h6.1a1.9 1.9 0 0 0 0-3.8H12"/><path d="M5.5 20.5l3.4-1.2h7.6l4.6-4.3"/><path d="M14.5 10.4s-3.7-2.2-3.7-4.7A2 2 0 0 1 14.5 4.6a2 2 0 0 1 3.7 1.1c0 2.5-3.7 4.7-3.7 4.7z" data-fill/>`},
  unsponsored:{ar:'غير مكفول', ctx:'شارة — القلب الناقص متقطع', d:`<path d="M2.5 14.5h3l3.8 3h6.1a1.9 1.9 0 0 0 0-3.8H12"/><path d="M5.5 20.5l3.4-1.2h7.6l4.6-4.3"/><path stroke-dasharray="1.6 1.9" d="M14.5 10.4s-3.7-2.2-3.7-4.7A2 2 0 0 1 14.5 4.6a2 2 0 0 1 3.7 1.1c0 2.5-3.7 4.7-3.7 4.7z"/>`},
  org:       {ar:'جهة كافلة', ctx:'شارة — مؤسسة', d:`<path d="M3 21h18"/><path d="M4 9.5L12 4l8 5.5z"/><path d="M6.5 18V12M10 18V12M14 18V12M17.5 18V12"/><path d="M4.5 18h15"/>`},
  branch:    {ar:'فرع', ctx:'عائلة', d:`<path d="M7 21V3"/><path d="M7 14c0-3.5 2.5-6 6.2-6.2"/>${leaf(13.2,7.8,19.5,6)}${leaf(7,6,3.8,3.2)}`},
  newborn:   {ar:'مولود جديد', ctx:'إجراء', d:`<path d="M3.5 12h13a6.5 6.5 0 0 1-13 0z"/><circle cx="12.5" cy="8.5" r="2"/><path d="M8 21l2-2.6M15 21l-2-2.6"/><path d="M19 4v4M17 6h4"/>`},
  wedding:   {ar:'فرح', ctx:'إعلان', d:`<circle cx="9" cy="14.5" r="4.8"/><circle cx="15" cy="14.5" r="4.8"/><path d="M15 5.3l1.4 1.6L15 8.5l-1.4-1.6z" data-fill/>`},
  meeting:   {ar:'اجتماع', ctx:'إعلان', d:`<circle cx="6" cy="8.3" r="1.8"/><circle cx="12" cy="6.3" r="1.8"/><circle cx="18" cy="8.3" r="1.8"/><path d="M3 14.2a3 3 0 0 1 6 0M9 12.2a3 3 0 0 1 6 0M15 14.2a3 3 0 0 1 6 0"/><path d="M2.5 17h19"/><path d="M6 17v4M18 17v4"/>`},
  alert:     {ar:'تنبيه', ctx:'إعلان — معيّن تطريز', d:`<path d="M12 2.8l9.2 9.2-9.2 9.2L2.8 12z"/><path d="M12 8v5"/>${dot(12,16,1.05)}`},
  announce:  {ar:'إعلان جديد', ctx:'إجراء', d:`<path d="M3.5 10v4h3l8 4.5v-13l-8 4.5z" data-fill/><path d="M18 9a4 4 0 0 1 0 6M20 6.5a7.5 7.5 0 0 1 0 11"/><path d="M6.5 14l1.4 6h2.4l-1-5"/>`},
  // ---- family features (D21–D26) ----
  tree:      {ar:'شجرة العائلة', ctx:'عائلة — جدّ وأبناء وأحفاد', d:`<rect x="8.8" y="2.5" width="6.4" height="4.6" rx="1.6" data-fill/><path d="M12 7.1v2.9M6 10h12M6 10v2.5M18 10v2.5"/><rect x="2.8" y="12.5" width="6.4" height="4.6" rx="1.6"/><rect x="14.8" y="12.5" width="6.4" height="4.6" rx="1.6"/><path d="M18 17.1v1.6"/><circle cx="18" cy="20.2" r="1.5"/>`},
  memorial:  {ar:'في الذاكرة', ctx:'هلال ونجمة — لا شموع', d:`<path d="M13.5 3.2A8.8 8.8 0 1 0 20.8 16 7.2 7.2 0 0 1 13.5 3.2z" data-fill/><path d="M17.6 6.2l.8 1.5 1.5.8-1.5.8-.8 1.5-.8-1.5-1.5-.8 1.5-.8z"/>`},
  tent:      {ar:'نزوح', ctx:'حالة السكن — خيمة', d:`<path d="M2.5 20.5h19"/><path d="M4 20.5L12 5.2l8 15.3" data-fill/><path d="M12 5.2V3"/><path d="M12 12l-2.8 8.5M12 12l2.8 8.5"/>`},
  aid:       {ar:'الاحتياجات', ctx:'طرد مساعدات', d:`<path d="M3.5 7.8L12 4l8.5 3.8v8.6L12 20.5l-8.5-4.1z" data-fill/><path d="M3.5 7.8L12 11.8l8.5-4M12 11.8v8.7"/><path d="M7.8 5.9l8.4 4"/>`},
  engagement:{ar:'خطوبة', ctx:'إعلان — خاتم', d:`<circle cx="12" cy="15.3" r="5.6"/><path d="M9.3 6.3l1.2-2.3h3l1.2 2.3L12 9.6z" data-fill/>`},
  graduation:{ar:'تخرّج', ctx:'إعلان وإنجاز', d:`<path d="M2.5 9.5L12 5l9.5 4.5L12 14z" data-fill/><path d="M6.5 11.6v4.2c0 1.5 2.5 2.9 5.5 2.9s5.5-1.4 5.5-2.9v-4.2"/><path d="M21.5 9.5V15"/>`},
  pride:     {ar:'فخر العائلة', ctx:'وسام بمعيّن تطريز', d:`<path d="M8 2.8l2.6 6.4M16 2.8l-2.6 6.4"/><circle cx="12" cy="14.8" r="5.8" data-fill/><path d="M12 11.6l3.2 3.2-3.2 3.2-3.2-3.2z"/>`},
  quran:     {ar:'حافظ للقرآن', ctx:'مصحف مفتوح على كرسي', d:`<path d="M12 6.4C10 4.9 7 4.4 3.5 4.9v10c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5v-10C17 4.4 14 4.9 12 6.4z" data-fill/><path d="M12 6.4v10"/><path d="M6.5 21l11-4.6M17.5 21l-11-4.6"/>`},
  history:   {ar:'تاريخ العائلة', ctx:'مخطوطة', d:`<path d="M7.5 5.5h11a2 2 0 0 1 0 4h-1V18a2.5 2.5 0 0 1-2.5 2.5H5.5" data-fill/><path d="M7.5 5.5a2 2 0 0 0-2 2V18a2.5 2.5 0 0 0 5 0v-1.5H8"/><path d="M10.5 10h4M10.5 13h4"/>`},
  stats:     {ar:'أرقام العائلة', ctx:'أعمدة', d:`<path d="M3 20.5h18"/><rect x="5" y="13" width="3" height="7.5" rx="1"/><rect x="10.5" y="8.5" width="3" height="12" rx="1" data-fill/><rect x="16" y="4.5" width="3" height="16" rx="1"/>`},
  parcel:    {ar:'توزيع المساعدات', ctx:'طرد بمعين تطريز', d:`<path d="M3.5 7.5L12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5L12 11.5l8.5-4M12 11.5v9"/><path d="M7.8 5.5l8.4 4" /><path d="M16.2 13.6l1.4 1.4-1.4 1.4-1.4-1.4z" data-fill/>`},
  health:    {ar:'الحالة الصحية', ctx:'قلب وعلامة رعاية', d:`<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z" data-fill/><path d="M12 10.5v5M9.5 13h5"/>`},
  flag:      {ar:'الأولوية', ctx:'راية', d:`<path d="M5.5 21V3.5"/><path d="M5.5 4.5h11l-2.5 4 2.5 4h-11" data-fill/>`},
  print:     {ar:'ملف للطباعة', ctx:'طابعة', d:`<path d="M7 8V3.5h10V8"/><rect x="3.5" y="8" width="17" height="8" rx="2" data-fill/><path d="M7 13.5h10v7H7z"/><path d="M9.5 16.5h5M9.5 18.5h3"/>`},
  checklist: {ar:'اكتمال البيانات', ctx:'قائمة تحقق', d:`<path d="M4 6.5l1.5 1.5 3-3M4 12.5l1.5 1.5 3-3"/><path d="M11.5 6.5h8.5M11.5 12.5h8.5M11.5 18.5h8.5"/><circle cx="6" cy="18.5" r="1.6"/>`},
  inbox:     {ar:'صندوق الإشعارات', ctx:'صندوق وارد', d:`<path d="M3.5 13.5l2.5-8h12l2.5 8v5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.5 13.5h5l1.5 2.5h4l1.5-2.5h5" data-fill/>`},
  // ---- actions ----
  add:       {ar:'إضافة', ctx:'إجراء', d:`<path d="M12 5v14M5 12h14"/>`},
  search:    {ar:'بحث', ctx:'إجراء', d:`<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.4 15.4L20.5 20.5"/><path d="M8 8.2a3.4 3.4 0 0 1 2.5-1.1"/>`},
  send:      {ar:'إرسال', ctx:'محادثة — يُعكس في RTL', d:`<path d="M20.5 3.5L3.5 10.5l7 3 3 7z" data-fill/><path d="M20.5 3.5l-10 10"/>`},
  back:      {ar:'رجوع', ctx:'تنقّل — يُعكس في RTL', d:`<path d="M15 5l-7 7 7 7"/>`},
  settings:  {ar:'الإعدادات', ctx:'نجمة تطريز ثمانية', d:`<path d="M12 2.5l2.7 3.3 4.2-.4-.4 4.2 3.3 2.7-3.3 2.7.4 4.2-4.2-.4L12 21.5l-2.7-3.3-4.2.4.4-4.2L2.2 12l3.3-2.7-.4-4.2 4.2.4z"/><circle cx="12" cy="12" r="3"/>`},
  edit:      {ar:'تعديل', ctx:'إجراء', d:`<path d="M4 20h4L19.3 8.7a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/><path d="M13 20h7"/>`},
  delete:    {ar:'حذف', ctx:'إجراء', d:`<path d="M4 6.5h16"/><path d="M9.5 6.5V4.5h5v2"/><path d="M6 6.5l1 13.5h10l1-13.5"/><path d="M10 10.5v6M14 10.5v6"/>`},
  approve:   {ar:'موافقة', ctx:'إجراء — ختم تطريز', d:`<path d="M12 2.8l9.2 9.2-9.2 9.2L2.8 12z" data-fill/><path d="M8.3 12.2l2.5 2.5 4.9-5"/>`},
  reject:    {ar:'رفض', ctx:'إجراء', d:`<path d="M12 2.8l9.2 9.2-9.2 9.2L2.8 12z"/><path d="M9.3 9.3l5.4 5.4M14.7 9.3l-5.4 5.4"/>`},
  report:    {ar:'إبلاغ', ctx:'محادثة', d:`<path d="M5 21V3.5"/><path d="M5 4h11.5l-2.5 4 2.5 4H5" data-fill/>`},
  block:     {ar:'حظر', ctx:'محادثة', d:`<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>`},
  mute:      {ar:'كتم', ctx:'محادثة', d:`<path d="M6.5 16.5h11l-1.5-2.2V10a4 4 0 0 0-6.6-3"/><path d="M8 10v4.3l-1.5 2.2"/><path d="M10 19.5a2 2 0 0 0 4 0"/><path d="M3.5 3.5l17 17"/>`},
  bell:      {ar:'الإشعارات', ctx:'إعدادات', d:`<path d="M6 16.5h12l-1.6-2.3V10a4.4 4.4 0 0 0-8.8 0v4.2z" data-fill/><path d="M10 19.5a2 2 0 0 0 4 0"/><path d="M12 3.5v1.1"/>`},
  offline:   {ar:'غير متصل', ctx:'شريط الحالة', d:`<path d="M4.5 12a10.5 10.5 0 0 1 15 0"/><path d="M8 15.5a5.5 5.5 0 0 1 8 0"/>${dot(12,19,1.1)}<path d="M4 4l16 16"/>`},
  image:     {ar:'صورة', ctx:'إرفاق صورة — إطار بغصن زيتون', d:`<rect x="3.5" y="4.5" width="17" height="15" rx="2" data-fill/><path d="M3.5 16.5l4.6-4.4 3.4 3.2 2.6-2.4 6.4 5.6"/>${dot(15.5,9,1.4)}`},
  datasaver: {ar:'توفير البيانات', ctx:'إعدادات — قطرة/ورقة', d:`<path d="M12 3s6.5 6.6 6.5 11a6.5 6.5 0 0 1-13 0C5.5 9.6 12 3 12 3z"/><path d="M12 20.5V12"/><path d="M12 15.5l2.6-2.4"/>`},
  lock:      {ar:'للمشرفين فقط', ctx:'خصوصية', d:`<rect x="5" y="10.5" width="14" height="10" rx="2.2"/><path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7"/><path d="M12 14.5v2.2"/>`},
  audit:     {ar:'سجل التدقيق', ctx:'إدارة', d:`<path d="M14 3.5H6.5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2H11"/><path d="M14 3.5l4.5 4.5v2.5"/><path d="M8 9h5M8 12.5h3"/><path d="M12.5 17.5s1.8-3 4.5-3 4.5 3 4.5 3-1.8 3-4.5 3-4.5-3-4.5-3z"/>${dot(17,17.5,1)}`},
  export:    {ar:'تصدير', ctx:'إدارة', d:`<path d="M12 14V3.5"/><path d="M8 7.5l4-4 4 4"/><path d="M5 12v6.5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V12"/>`},
  idcard:    {ar:'رقم الهوية (مخفي)', ctx:'خصوصية', d:`<rect x="2.8" y="5" width="18.4" height="14" rx="2.2"/><circle cx="8.3" cy="10.8" r="1.8"/><path d="M5.6 15.8a2.8 2.8 0 0 1 5.4 0"/><path d="M13.5 10h4.5"/><path d="M13.5 13.5h.01M15.5 13.5h.01M17.5 13.5h.01" stroke-width="2.2"/>`},
  phone:     {ar:'الجوال', ctx:'دخول', d:`<rect x="6.5" y="2.5" width="11" height="19" rx="2.6"/><path d="M10.5 18.5h3"/>`},
  shield:    {ar:'رمز التحقق', ctx:'دخول', d:`<path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/><path d="M9 12h.01M12 12h.01M15 12h.01" stroke-width="2.4"/>`},
  calendar:  {ar:'التاريخ', ctx:'نموذج', d:`<rect x="3.5" y="5" width="17" height="15.5" rx="2.2"/><path d="M3.5 10h17"/><path d="M8 3v4M16 3v4"/><path d="M12 13.3l1.5 1.7-1.5 1.7-1.5-1.7z"/>`},
  retry:     {ar:'إعادة المحاولة', ctx:'حالة الخطأ', d:`<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4v4h-4"/>`},
  logout:    {ar:'تسجيل الخروج', ctx:'حساب', d:`<path d="M10 4.5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h4"/><path d="M14 8l4 4-4 4"/><path d="M18 12H9"/>`},
  // ---- chat (D59) ----
  mic:       {ar:'رسالة صوتية', ctx:'محادثة', d:`<rect x="9" y="2.8" width="6" height="11" rx="3" data-fill/><path d="M5.8 11a6.2 6.2 0 0 0 12.4 0"/><path d="M12 17.2v3.8M8.8 21h6.4"/>`},
  play:      {ar:'تشغيل', ctx:'محادثة', d:`<path d="M7.5 4.8v14.4L19 12z" data-fill/>`},
  pause:     {ar:'إيقاف مؤقت', ctx:'محادثة', d:`<rect x="6.5" y="4.8" width="3.6" height="14.4" rx="1.2" data-fill/><rect x="13.9" y="4.8" width="3.6" height="14.4" rx="1.2" data-fill/>`},
  stop:      {ar:'إيقاف', ctx:'محادثة', d:`<rect x="5.5" y="5.5" width="13" height="13" rx="2.5" data-fill/>`},
  pin:       {ar:'تثبيت', ctx:'محادثة — دبوس', d:`<path d="M9 3.5h6l-1 5.5 3.5 3.5h-11L10 9z" data-fill/><path d="M12 12.5V21"/>`},
  reply:     {ar:'رد', ctx:'محادثة — يُعكس في RTL', d:`<path d="M9.5 6L4 11.5 9.5 17"/><path d="M4 11.5h9.5a6.5 6.5 0 0 1 6.5 6.5v1"/>`},
  close:     {ar:'إغلاق', ctx:'زر — إغلاق أو إلغاء', d:`<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`},
  down:      {ar:'إلى الأسفل', ctx:'محادثة — آخر الرسائل', d:`<path d="M6 9.5l6 6 6-6"/>`},
  person:    {ar:'شخص', ctx:'صورة افتراضية', d:`<circle cx="12" cy="8.2" r="3.8" data-fill/><path d="M4.5 20.5v-.8a6.2 6.2 0 0 1 6.2-6.2h2.6a6.2 6.2 0 0 1 6.2 6.2v.8"/>`},
  group:     {ar:'مجموعة', ctx:'صورة افتراضية للمجموعة', d:`<circle cx="12" cy="8" r="3.2" data-fill/><path d="M6.2 19.5v-.6a5 5 0 0 1 5-5h1.6a5 5 0 0 1 5 5v.6"/><circle cx="5.2" cy="9.6" r="2.2"/><path d="M1.8 18.5v-.4a3.4 3.4 0 0 1 3.4-3.4h.6"/><circle cx="18.8" cy="9.6" r="2.2"/><path d="M22.2 18.5v-.4a3.4 3.4 0 0 0-3.4-3.4h-.6"/>`},
  copy:      {ar:'نسخ', ctx:'محادثة', d:`<rect x="8.5" y="8.5" width="11.5" height="12" rx="2" data-fill/><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2V14a2 2 0 0 0 2 2h2.5"/>`},
  smile:     {ar:'تفاعل', ctx:'محادثة', d:`<circle cx="12" cy="12" r="8.5" data-fill/><path d="M8.6 14.2a4.4 4.4 0 0 0 6.8 0"/>${dot(9.2,9.8,1)}${dot(14.8,9.8,1)}`},
  check:     {ar:'أُرسلت', ctx:'محادثة — علامة', d:`<path d="M5 12.5l4.2 4.2L19 7"/>`},
  checks:    {ar:'قُرئت', ctx:'محادثة — علامتان', d:`<path d="M2.5 12.8l4 4L15 8"/><path d="M11.5 16.3l.5.5L21.5 7.3"/>`},
};
const svg=(d,fill=false)=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${fill?d.replaceAll('data-fill','fill="currentColor" fill-opacity="0.22"'):d.replaceAll(' data-fill','')}</svg>`;
for(const [k,v] of Object.entries(icons)){
  writeFileSync(`/home/user/abutair/assets/icons/${k}.svg`,svg(v.d));
  if(v.d.includes('data-fill')) writeFileSync(`/home/user/abutair/assets/icons/${k}.active.svg`,svg(v.d,true));
}
// preview sheet
const cell=(k,v,fill)=>`<div class="c"><div class="i">${svg(v.d,fill)}</div><div class="n">${v.ar}</div><div class="k">${k}</div></div>`;
const all=Object.entries(icons).map(([k,v])=>cell(k,v,false)).join('');
const tabs=['home','chats','family','household','census'];
const tabbar=(active,dark)=>`<div class="tb ${dark?'dk':''}">${tabs.map(t=>`<span class="${t===active?'on':''}">${svg(icons[t].d,t===active)}<b>${icons[t].ar.split(' /')[0]}</b></span>`).join('')}</div>`;
const badge=(k,col)=>`<span class="bd" style="color:${col}">${svg(icons[k].d)}${icons[k].ar}</span>`;
writeFileSync('/home/user/abutair/design/icons.html',`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;700&display=swap" rel="stylesheet"><style>
*{box-sizing:border-box;margin:0}body{font-family:'IBM Plex Sans Arabic';background:#FAF7F0;color:#1F2119;padding:32px;width:1500px}
h1{font-size:26px}h2{font-size:18px;margin:26px 0 12px}p{color:#5A5A4E;font-size:14px}
.g{display:grid;grid-template-columns:repeat(9,1fr);gap:10px}.c{background:#fff;border:1px solid #DDD9CC;border-radius:12px;padding:14px 6px 10px;text-align:center}
.i{color:#3B5A2B;height:44px;display:grid;place-items:center}.i svg{width:40px;height:40px}.n{font-size:13px;font-weight:500;margin-top:6px}.k{font-size:11px;color:#8C8A7C;font-family:monospace}
.row{display:flex;gap:24px;flex-wrap:wrap;align-items:center}
.tb{display:flex;width:420px;justify-content:space-around;background:#fff;border:1px solid #DDD9CC;border-radius:16px;padding:10px 4px 12px;color:#5A5A4E}
.tb span{display:flex;flex-direction:column;align-items:center;gap:3px;font-size:12px}.tb svg{width:26px;height:26px}.tb b{font-weight:500}.tb .on{color:#3B5A2B}.tb .on b{font-weight:700}
.dk{background:#1B1E17;border-color:#2c2f27;color:#A8A699}.dk .on{color:#A9C78F}
.bd{display:inline-flex;align-items:center;gap:5px;border:1.5px solid currentColor;border-radius:99px;padding:3px 10px 3px 12px;font-size:14px;font-weight:500;background:#fff}.bd svg{width:18px;height:18px}
.dkp{background:#11130E;padding:16px;border-radius:16px;display:flex;gap:10px;flex-wrap:wrap}.dkp .bd{background:#1B1E17}
.sizes{display:flex;gap:18px;align-items:end;color:#1F2119}
</style></head><body>
<h1>أيقونات عائلة أبو طير — مرسومة يدويًا</h1>
<p>شبكة ٢٤ بكسل · خط ١٫٧٥ · أطراف دائرية · الزخارف: غصن الزيتون، القنطرة الغزّية، معيّن التطريز. الأيقونة تُرافقها كلمة دائمًا.</p>
<h2>شريط التبويبات (النشط بتعبئة خفيفة)</h2>
<div class="row">${tabbar('home')}${tabbar('family',true)}</div>
<h2>الشارات في سياقها</h2>
<div class="row">${badge('orphan','#7A5200')}${badge('unsponsored','#9E4422')}${badge('sponsored','#3B5A2B')}${badge('widow','#1F2119')}${badge('martyr','#1F2119')}${badge('deceased','#1F2119')}${badge('provider','#3B5A2B')}${badge('lock','#5A5A4E')}</div>
<div class="dkp" style="margin-top:12px">${badge('orphan','#E6C068')}${badge('unsponsored','#EE9C77')}${badge('sponsored','#A9C78F')}${badge('widow','#ECEBE3')}${badge('martyr','#ECEBE3')}${badge('deceased','#ECEBE3')}</div>
<h2>الأحجام (١٦ · ٢٠ · ٢٤ · ٣٢ · ٤٨)</h2>
<div class="sizes">${['family','orphan','settings','approve'].map(k=>[16,20,24,32,48].map(s=>`<span style="width:${s}px;height:${s}px;display:inline-block">${svg(icons[k].d)}</span>`).join('')).join('<span style="width:24px"></span>')}</div>
<h2>المجموعة كاملة (${Object.keys(icons).length} أيقونة)</h2><div class="g">${all}</div>
</body></html>`);
console.log(Object.keys(icons).length,'icons');

// React Native data module (rendered with react-native-svg SvgXml; `currentColor` follows the `color` prop).
const ts = `// GENERATED by design/tools/icons.mjs — do not edit by hand.\nexport const ICONS = {\n${Object.entries(icons).map(([k, v]) => `  ${JSON.stringify(k)}: { xml: ${JSON.stringify(svg(v.d))}, active: ${JSON.stringify(v.d.includes('data-fill') ? svg(v.d, true) : svg(v.d))} },`).join('\n')}\n} as const;\nexport type IconName = keyof typeof ICONS;\n`;
writeFileSync('/home/user/abutair/apps/mobile/src/components/icons-data.ts', ts);
