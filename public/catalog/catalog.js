const productsDiv = document.getElementById('products');
const search = document.getElementById('search');
const category = document.getElementById('category');
const message = document.getElementById('message');
const details = document.getElementById('details');

// Banner used by the shared API helper
message.id = 'error-banner';

// Load categories
async function loadCatalogCategories() {
    const res = await apiFetch('/api/catalog/categories');

    if (!res || !res.ok) return;

    const body = await res.json();

    body.data.forEach(c => {
        const option = document.createElement('option');
        option.value = c.id;
        option.textContent = c.name;
        category.appendChild(option);
    });
}

// Load products
async function loadCatalogProducts() {
    const params = new URLSearchParams();

    if (search.value.trim()) {
        params.set('q', search.value.trim());
    }

    if (category.value) {
        params.set('category_id', category.value);
    }

    const res = await apiFetch(
        '/api/catalog/products?' + params.toString()
    );

    if (!res || !res.ok) {
        productsDiv.innerHTML = '';
        message.textContent = 'Products are unavailable.';
        message.style.display = 'block';
        return;
    }

    hideBanner();

    const body = await res.json();

    productsDiv.innerHTML = '';

    if (body.data.length === 0) {
        productsDiv.textContent = 'No products found.';
        return;
    }

    body.data.forEach(p => {
        const card = document.createElement('div');
        card.className = 'product';

        const icons = {
            1: '📒',
            2: '✏️',
            3: '💾',
            4: '📚',
            5: '🎧'
        };

        card.innerHTML = `
            <div class="product-icon">
                ${icons[p.id] || '📦'}
            </div>
            <h3>${escapeHtml(p.name)}</h3>
            <p class="price">
                $${Number(p.price).toFixed(2)}
            </p>
            <p class="stock">
                In stock: ${Number(p.stock)}
            </p>
            <button class="add-cart" ${Number(p.stock) <= 0 ? "disabled" : ""}>Add to cart</button>
            <button class="details-button">View Details</button>
        `;

        card.querySelector('.add-cart').addEventListener('click', e => addCatalogItem(p.id, e.currentTarget));
        card.querySelector('.details-button').addEventListener(
            'click', () => viewDetails(p.id)
        );

        productsDiv.appendChild(card);
    });
}

// Product details
async function viewDetails(id) {
    const res = await apiFetch(
        '/api/catalog/products/' + id
    );

    if (!res || !res.ok) {
        showBanner('Product details are unavailable.');
        return;
    }

    const p = await res.json();

    document.getElementById('productDetails').innerHTML = `
        <h2>${escapeHtml(p.name)}</h2>
        <p>Product ID: ${Number(p.id)}</p>
        <p>Price: $${Number(p.price).toFixed(2)}</p>
        <p>Stock: ${Number(p.stock)}</p>
    `;

    details.showModal();
}

document.getElementById('closeDetails')
    .addEventListener('click', () => details.close());

search.addEventListener('input', loadCatalogProducts);
category.addEventListener('change', loadCatalogProducts);

loadCatalogCategories();
loadCatalogProducts();
async function addCatalogItem(id, button) {
    button.disabled = true;
    hideBanner();
    const status = document.getElementById('cart-status');
    status.textContent = '';
    try {
        const res = await apiFetch('/api/cart', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({product_id: Number(id), qty: 1})});
        if (!res) return;
        if (res.status === 401) { window.location.href = '/auth/login.html'; return; }
        if (!res.ok) { showBanner('Could not add this product to your cart.'); return; }
        status.textContent = 'Added to your cart.';
        button.textContent = 'Added ✓';
    } finally { button.disabled = false; }
}
