/* يُطبَّق الوضع المحفوظ قبل الرسم لتفادي وميض الألوان. لا يلمس غير سمة data-theme. */
(function () {
  try {
    var t = localStorage.getItem('ghs-theme');
    if (t === 'dark' || t === 'light') document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* التخزين غير متاح: نبقى على إعداد النظام */ }
})();
