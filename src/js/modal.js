/* =====================================================================
   النوافذ المنبثقة
   ===================================================================== */
'use strict';

function openModal(o) {
  const root = $('#modal-root');
  if (!root) return;
  const acts = (o.actions || []).map(a =>
    '<button class="btn ' + (a.primary ? 'primary' : a.danger ? 'danger' : a.ghost ? 'ghost' : '') + (a.sm ? ' sm' : '') + '" data-act="' + a.act + '"' + (a.id ? ' data-id="' + esc(a.id) + '"' : '') + '>' +
    (a.icon ? icon(a.icon) : '') + esc(a.label) + '</button>').join('');
  root.innerHTML = '<div class="modal-backdrop" data-act="modal-backdrop"><div class="modal-card' + (o.wide ? ' wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(o.title) + '">' +
    '<div class="modal-head"><div><h2>' + esc(o.title) + '</h2>' + (o.sub ? '<p class="muted">' + esc(o.sub) + '</p>' : '') + '</div>' +
    '<button class="icon-btn" data-act="close-modal" aria-label="إغلاق">' + icon('x') + '</button></div>' +
    '<div class="modal-body">' + o.body + '</div>' +
    (acts ? '<div class="modal-foot">' + acts + '</div>' : '') +
    '</div></div>';
  document.body.style.overflow = 'hidden';
  const mb = root.querySelector('.modal-body');
  if (mb) mb.scrollTop = 0;
}

function closeModal() {
  const root = $('#modal-root');
  if (root) root.innerHTML = '';
  document.body.style.overflow = '';
}

function confirmModal(title, text, act, id, danger) {
  openModal({
    title,
    body: '<p class="small">' + esc(text) + '</p>',
    actions: [
      { label: 'إلغاء', act: 'close-modal', ghost: true },
      { label: 'تأكيد', act, id, danger: danger !== false, primary: danger === false }
    ]
  });
}
