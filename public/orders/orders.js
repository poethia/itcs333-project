// m4_orders pages — checkout, order history, order details.
// Uses apiFetch / escapeHtml from the shared /app.js (503 -> inline banner, no crash).
// Which page is running is set by <body data-page="checkout|history|detail">.

'use strict';

function money(n) {
  return '$' + Number(n).toFixed(2);
}

function formatDate(iso) {
  const d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}

function showNotice(message, kind) {
  const el = document.getElementById('notice');
  if (!el) return;
  el.textContent = message; // textContent: never inject server text as HTML
  el.className = 'notice ' + (kind || '');
  el.style.display = 'block';
}

// Best-effort product names (M2). If the catalog is down we just show "Product #id".
async function loadProductNames() {
  const names = {};
  try {
    const res = await fetch('/api/catalog/products');
    if (res.ok) {
      const body = await res.json();
      (body.data || []).forEach((p) => { names[p.id] = p.name; });
    }
  } catch (e) { /* ignore: orders work without names */ }
  return names;
}

function productLabel(names, id) {
  return names[id] ? escapeHtml(names[id]) : 'Product #' + Number(id);
}

// Handles the errors every endpoint can return. Returns true if it handled one.
function handleCommonErrors(res, body) {
  if (res.status === 401) {
    showNotice('Please log in first to see your orders.', 'error');
    return true;
  }
  return false;
}

// ---------- Checkout page ----------
async function initCheckout() {
  const tbody = document.getElementById('cart-body');
  const totalEl = document.getElementById('cart-total');
  const btn = document.getElementById('place-order');
  btn.disabled = true;

  const res = await apiFetch('/api/cart');
  if (!res) return; // banner already shown
  const body = await res.json();
  if (handleCommonErrors(res, body)) return;
  if (!res.ok) { showNotice('Could not load your cart.', 'error'); return; }

  const names = await loadProductNames();
  const lines = body.data || [];
  if (lines.length === 0) {
    showNotice('Your cart is empty. Add some products first.', '');
    return;
  }
  tbody.innerHTML = lines.map((l) =>
    `<tr><td>${productLabel(names, l.product_id)}</td>` +
    `<td class="num">${Number(l.qty)}</td>` +
    `<td class="num">${money(l.unit_price)}</td>` +
    `<td class="num">${money(l.subtotal)}</td></tr>`
  ).join('');
  totalEl.textContent = money(body.total);
  btn.disabled = false;

  btn.addEventListener('click', async () => {
    btn.disabled = true; // prevent double submit
    const r = await apiFetch('/api/orders', { method: 'POST' });
    if (!r) { btn.disabled = false; return; }
    const data = await r.json();
    if (r.status === 201) {
      window.location.href = 'detail.html?id=' + encodeURIComponent(data.id) + '&placed=1';
      return;
    }
    if (data.error === 'INSUFFICIENT_STOCK') {
      showNotice('Not enough stock for ' + (names[data.product_id] || 'product #' + data.product_id) +
        '. Please lower the quantity in your cart.', 'error');
    } else if (data.error === 'CART_EMPTY') {
      showNotice('Your cart is empty.', 'error');
    } else if (data.error === 'AUTH_REQUIRED') {
      showNotice('Your session expired. Please log in again.', 'error');
    } else {
      showNotice('Could not place the order. Please try again.', 'error');
    }
    btn.disabled = false;
  });
}

// ---------- Order history page ----------
async function initHistory() {
  const tbody = document.getElementById('orders-body');
  const res = await apiFetch('/api/orders');
  if (!res) return;
  const body = await res.json();
  if (handleCommonErrors(res, body)) return;
  if (!res.ok) { showNotice('Could not load your orders.', 'error'); return; }

  const orders = body.data || [];
  if (orders.length === 0) {
    showNotice('You have no orders yet.', '');
    return;
  }
  tbody.innerHTML = orders.map((o) =>
    `<tr><td>#${Number(o.id)}</td>` +
    `<td>${escapeHtml(formatDate(o.created_at))}</td>` +
    `<td class="num">${money(o.total)}</td>` +
    `<td><a href="detail.html?id=${Number(o.id)}">View</a></td></tr>`
  ).join('');
}

// ---------- Order details page ----------
async function initDetail() {
  const params = new URLSearchParams(window.location.search);
  const id = parseInt(params.get('id'), 10);
  if (!id || id < 1) { showNotice('No order selected.', 'error'); return; }
  if (params.get('placed') === '1') showNotice('Thank you! Your order was placed.', 'success');

  const res = await apiFetch('/api/orders/' + id);
  if (!res) return;
  const body = await res.json();
  if (handleCommonErrors(res, body)) return;
  if (res.status === 403) { showNotice('You are not allowed to view this order.', 'error'); return; }
  if (res.status === 404) { showNotice('Order not found.', 'error'); return; }
  if (!res.ok) { showNotice('Could not load the order.', 'error'); return; }

  const names = await loadProductNames();
  document.getElementById('order-title').textContent = 'Order #' + body.id;
  document.getElementById('order-date').textContent = formatDate(body.created_at);
  document.getElementById('order-body').innerHTML = body.items.map((i) =>
    `<tr><td>${productLabel(names, i.product_id)}</td>` +
    `<td class="num">${Number(i.qty)}</td>` +
    `<td class="num">${money(i.unit_price)}</td>` +
    `<td class="num">${money(i.qty * i.unit_price)}</td></tr>`
  ).join('');
  document.getElementById('order-total').textContent = money(body.total);
  document.getElementById('order-details').style.display = 'block';
}

document.addEventListener('DOMContentLoaded', () => {
  const page = document.body.dataset.page;
  if (page === 'checkout') initCheckout();
  else if (page === 'history') initHistory();
  else if (page === 'detail') initDetail();
});
