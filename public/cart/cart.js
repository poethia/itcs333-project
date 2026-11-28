'use strict';
const cartUI = {
  lines: [], products: new Map(), signedIn: false, busy: false,
  ready: false, catalogReady: false
};
const byId = id => document.getElementById(id);
const money = value => '$' + Number(value).toFixed(2);

function cartMessage(text, error = false) {
  const box = byId('message');
  box.textContent = text;
  box.classList.toggle('error', error);
  box.hidden = !text;
}
async function cartRequest(path, method = 'GET', body) {
  const options = {method, credentials: 'same-origin', headers: {Accept: 'application/json'}};
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await apiFetch(path, options);
  if (!response) return null;
  try {return {ok: response.ok, status: response.status, body: await response.json()};}
  catch (_) {cartMessage('The server returned an unexpected response. Please refresh.', true); return null;}
}
function cartError(result) {
  if (result.status === 401) {
    cartUI.signedIn = false;
    byId('guest').hidden = false;
    byId('cart-content').hidden = true;
    return;
  }
  const messages = {
    AUTH_REQUIRED: 'Sign in to manage your cart.',
    PRODUCT_NOT_FOUND: 'This product is no longer available.',
    NOT_FOUND: 'This cart item no longer exists. Refresh your cart.',
    VALIDATION: 'Choose a product and a whole-number quantity of at least 1.'
  };
  cartMessage(messages[result.body.error] || 'Unable to complete the request. Please try again.', true);
}
function positiveQuantity(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 ? n : null;
}
function cartControls() {
  byId('add-button').disabled = cartUI.busy || !cartUI.catalogReady || !cartUI.signedIn;
  byId('product').disabled = cartUI.busy || !cartUI.catalogReady;
  byId('refresh').disabled = cartUI.busy;
  byId('checkout').disabled = cartUI.busy || !cartUI.ready || !cartUI.lines.length;
  byId('cart-lines').querySelectorAll('button, input').forEach(el => {el.disabled = cartUI.busy;});
}
function cartElement(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function renderCart(total) {
  const list = byId('cart-lines');
  list.replaceChildren();
  const count = cartUI.lines.reduce((sum, line) => sum + line.qty, 0);
  byId('item-count').textContent = count + (count === 1 ? ' item' : ' items');
  byId('summary-count').textContent = count;
  byId('subtotal').textContent = money(total);
  byId('total').textContent = money(total);
  byId('empty').hidden = cartUI.lines.length !== 0;
  for (const line of cartUI.lines) {
    const product = cartUI.products.get(line.product_id);
    const name = product ? product.name : 'Product #' + line.product_id;
    const article = cartElement('article', 'line');
    const icon = cartElement('div', 'product-icon', '▤');
    icon.setAttribute('aria-hidden', 'true');
    const details = cartElement('div');
    details.append(cartElement('h3', '', name), cartElement('p', 'unit-price', money(line.unit_price) + ' each'));
    const actions = cartElement('div', 'line-actions');
    const input = cartElement('input');
    input.type = 'number'; input.min = '1'; input.step = '1'; input.value = line.qty;
    input.setAttribute('aria-label', 'Quantity for ' + name);
    const save = cartElement('button', 'save', 'Update'); save.type = 'button';
    const remove = cartElement('button', 'remove', 'Remove'); remove.type = 'button';
    remove.setAttribute('aria-label', 'Remove ' + name);
    save.addEventListener('click', () => {
      const qty = positiveQuantity(input.value);
      if (qty === null) {cartMessage('Quantity must be a whole number of at least 1.', true); input.focus(); return;}
      changeCart('/api/cart/' + line.id, 'PATCH', {qty}, 'Quantity updated.');
    });
    remove.addEventListener('click', () => changeCart('/api/cart/' + line.id, 'DELETE', undefined, 'Item removed.'));
    actions.append(input, save, remove); details.append(actions);
    article.append(icon, details, cartElement('p', 'line-price', money(line.subtotal)));
    list.append(article);
  }
  cartControls();
}
async function loadCart() {
  cartUI.ready = false;
  cartControls();
  const result = await cartRequest('/api/cart');
  byId('loading').hidden = true;
  if (!result) return false;
  if (!result.ok) {cartError(result); return false;}
  cartUI.signedIn = true;
  cartUI.ready = true;
  cartUI.lines = result.body.data;
  byId('guest').hidden = true;
  byId('cart-content').hidden = false;
  renderCart(result.body.total);
  return true;
}
async function loadCartProducts() {
  const result = await cartRequest('/api/catalog/products');
  const select = byId('product');
  select.replaceChildren(new Option('Choose a product', ''));
  if (!result || !result.ok) {
    select.options[0].textContent = 'Products temporarily unavailable';
    if (result) showBanner('Products are temporarily unavailable. Your existing cart can still be managed.');
    cartUI.catalogReady = false; cartControls(); return;
  }
  cartUI.products = new Map(result.body.data.map(product => [product.id, product]));
  for (const product of result.body.data) {
    select.add(new Option(product.name + ' — ' + money(product.price), product.id));
  }
  cartUI.catalogReady = result.body.data.length > 0;
  if (!cartUI.catalogReady) select.options[0].textContent = 'No products available';
  if (cartUI.ready) renderCart(Number(byId('total').textContent.slice(1)));
  cartControls();
}
async function changeCart(path, method, body, success) {
  if (cartUI.busy) return;
  cartUI.busy = true; cartControls(); cartMessage('');
  try {
    const result = await cartRequest(path, method, body);
    if (!result) {cartUI.ready = false; return;}
    if (!result.ok) {cartError(result); return;}
    if (await loadCart()) cartMessage(success);
    else cartMessage('The change was saved, but the cart could not refresh. Use Refresh before continuing.', true);
  } finally {cartUI.busy = false; cartControls();}
}
byId('add-form').addEventListener('submit', async event => {
  event.preventDefault();
  const product_id = positiveQuantity(byId('product').value);
  const qty = positiveQuantity(byId('add-qty').value);
  if (product_id === null || qty === null) {cartMessage('Choose a product and a whole-number quantity of at least 1.', true); return;}
  await changeCart('/api/cart', 'POST', {product_id, qty}, 'Added to your cart.');
});
byId('refresh').addEventListener('click', async () => {
  if (cartUI.busy) return;
  cartUI.busy = true; hideBanner(); cartMessage(''); cartControls();
  try {await Promise.all([loadCart(), loadCartProducts()]);}
  finally {cartUI.busy = false; cartControls();}
});
byId('checkout').addEventListener('click', async () => {
  if (cartUI.busy || !cartUI.ready || !cartUI.lines.length) return;
  cartUI.busy = true; cartControls();
  try {
    // M4 owns creating orders. M3 only hands off to the team's order page.
    const result = await cartRequest('/api/orders');
    if (!result) return;
    if (!result.ok) {cartError(result); return;}
    const page = await apiFetch('/orders/index.html');
    if (!page) return;
    if (!page.ok) {cartMessage('Checkout is not connected yet. Your items remain saved in your cart.', true); return;}
    window.location.assign('/orders/index.html');
  } finally {cartUI.busy = false; cartControls();}
});
Promise.all([loadCart(), loadCartProducts()]).catch(() => {
  byId('loading').hidden = true;
  cartMessage('Unable to load the cart. Please refresh and try again.', true);
});
