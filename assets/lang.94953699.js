/* صفحة الجذر: يحوّل إلى لغة المتصفح (أو آخر لغة اختارها الزائر). أضف ?stay لرؤية قائمة اللغات. */
(function () {
  var codes = (document.body.getAttribute('data-codes') || 'en').split(',');
  if (/(^|[?&])stay(=|&|$)/.test(location.search)) return;
  var pick = null;
  try {
    var saved = localStorage.getItem('ghs-lang');
    if (saved && codes.indexOf(saved) >= 0) pick = saved;
  } catch (e) { /* لا شيء */ }
  if (!pick) {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en'];
    for (var i = 0; i < list.length && !pick; i++) {
      var c = String(list[i]).toLowerCase().split('-')[0];
      if (codes.indexOf(c) >= 0) pick = c;
    }
  }
  location.replace((pick || 'en') + '/' + (document.body.getAttribute('data-index') || '') + location.hash);
})();
