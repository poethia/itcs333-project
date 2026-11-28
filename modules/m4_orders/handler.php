<?php
declare(strict_types=1);

/**
 * m4_orders handler — checkout, order history, order details.
 * Contract: contracts/orders.md (frozen; read only).
 *
 * Routes (the router gives us the part after /api/orders in $GLOBALS['__route']['rest']):
 *   POST /api/orders        checkout: cart -> order, stock decremented, cart cleared
 *   GET  /api/orders        current user's order history
 *   GET  /api/orders/{id}   one order with items (owner or admin only)
 *
 * Tables owned: orders, order_items. Cart (cart_items) and stock (products.stock)
 * belong to other modules; we only read the cart, decrement stock and clear the
 * cart as the contract describes. No real payment is performed.
 */

$rest = $GLOBALS['__route']['rest'] ?? '';
$method = http_method();
$pdo = db();

/** Current user id from the session (set by M1 on login) or a 401. */
function m4_require_user(): int
{
    if (empty($_SESSION['user_id'])) {
        send_error(401, 'AUTH_REQUIRED');
    }
    return (int) $_SESSION['user_id'];
}

/** ISO-8601 UTC timestamp (portable: stored as TEXT). */
function m4_now(): string
{
    return gmdate('Y-m-d\TH:i:s\Z');
}

/** Is this user an admin? (admins may view any order). */
function m4_is_admin(PDO $pdo, int $uid): bool
{
    $stmt = $pdo->prepare('SELECT is_admin FROM users WHERE id = ?');
    $stmt->execute([$uid]);
    $row = $stmt->fetch();
    return $row && (int) $row['is_admin'] === 1;
}

/** Build the contract's Order shape (order row + its items). */
function m4_order_shape(PDO $pdo, array $order): array
{
    $stmt = $pdo->prepare(
        'SELECT product_id, qty, unit_price FROM order_items WHERE order_id = ? ORDER BY id'
    );
    $stmt->execute([(int) $order['id']]);
    $items = [];
    foreach ($stmt->fetchAll() as $i) {
        $items[] = [
            'product_id' => (int) $i['product_id'],
            'qty' => (int) $i['qty'],
            'unit_price' => (float) $i['unit_price'],
        ];
    }
    return [
        'id' => (int) $order['id'],
        'user_id' => (int) $order['user_id'],
        'total' => (float) $order['total'],
        'created_at' => $order['created_at'],
        'items' => $items,
    ];
}

/**
 * Turn the user's cart into an order inside ONE transaction, so a failure
 * half-way never leaves a saved order without stock changes (or vice versa).
 *
 * Returns ['order' => array] on success, or ['status' => int, 'error' => string,
 * 'extra' => array] on a business error (nothing is changed in that case).
 */
function m4_checkout(PDO $pdo, int $uid): array
{
    $pdo->beginTransaction();
    try {
        // 1) Read the cart. Lines of the same product are merged so the stock
        //    check uses the real total quantity wanted for that product.
        $cart = $pdo->prepare(
            'SELECT c.product_id, SUM(c.qty) AS qty, p.price, p.stock
             FROM cart_items c
             JOIN products p ON p.id = c.product_id
             WHERE c.user_id = ?
             GROUP BY c.product_id, p.price, p.stock
             ORDER BY MIN(c.id)'
        );
        $cart->execute([$uid]);
        $lines = $cart->fetchAll();

        if (!$lines) {
            $pdo->rollBack();
            return ['status' => 400, 'error' => 'CART_EMPTY', 'extra' => []];
        }

        // 2) Check stock for every line BEFORE changing anything.
        foreach ($lines as $l) {
            if ((int) $l['qty'] > (int) $l['stock']) {
                $pdo->rollBack();
                return [
                    'status' => 409,
                    'error' => 'INSUFFICIENT_STOCK',
                    'extra' => ['product_id' => (int) $l['product_id']],
                ];
            }
        }

        // 3) Total, computed on the server from current prices (never trust the client).
        $total = 0.0;
        foreach ($lines as $l) {
            $total += (float) $l['price'] * (int) $l['qty'];
        }
        $total = round($total, 2);

        // 4) Save the order and its items (unit_price is a snapshot of the price now).
        $createdAt = m4_now();
        $orderId = db_insert_and_get_id($pdo, 'orders', [
            'user_id' => $uid,
            'total' => $total,
            'created_at' => $createdAt,
        ]);

        $insItem = $pdo->prepare(
            'INSERT INTO order_items (order_id, product_id, qty, unit_price) VALUES (?, ?, ?, ?)'
        );
        // The "AND stock >= ?" guard makes the decrement safe even if another
        // checkout bought the same product between our check and this update.
        $decStock = $pdo->prepare(
            'UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?'
        );
        foreach ($lines as $l) {
            $pid = (int) $l['product_id'];
            $qty = (int) $l['qty'];
            $decStock->execute([$qty, $pid, $qty]);
            if ($decStock->rowCount() !== 1) {
                $pdo->rollBack();
                return ['status' => 409, 'error' => 'INSUFFICIENT_STOCK', 'extra' => ['product_id' => $pid]];
            }
            $insItem->execute([$orderId, $pid, $qty, (float) $l['price']]);
        }

        // 5) Empty the cart, only now that everything above succeeded.
        $pdo->prepare('DELETE FROM cart_items WHERE user_id = ?')->execute([$uid]);

        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        return ['status' => 500, 'error' => 'SERVER_ERROR', 'extra' => []];
    }

    return ['order' => m4_order_shape($pdo, [
        'id' => $orderId,
        'user_id' => $uid,
        'total' => $total,
        'created_at' => $createdAt,
    ])];
}

if ($method === 'POST' && $rest === '') {
    // ---- Checkout ----
    $uid = m4_require_user();
    $result = m4_checkout($pdo, $uid);
    if (isset($result['error'])) {
        send_error($result['status'], $result['error'], $result['extra']);
    }
    send_json(201, $result['order']);
}

if ($method === 'GET' && $rest === '') {
    // ---- Order history (newest first) ----
    $uid = m4_require_user();
    $stmt = $pdo->prepare(
        'SELECT id, total, created_at FROM orders WHERE user_id = ? ORDER BY id DESC'
    );
    $stmt->execute([$uid]);
    $data = [];
    foreach ($stmt->fetchAll() as $o) {
        $data[] = [
            'id' => (int) $o['id'],
            'total' => (float) $o['total'],
            'created_at' => $o['created_at'],
        ];
    }
    send_json(200, ['data' => $data]);
}

if ($method === 'GET' && preg_match('#^/(\d+)$#', $rest, $m)) {
    // ---- Order details (owner or admin only) ----
    $uid = m4_require_user();
    $stmt = $pdo->prepare('SELECT id, user_id, total, created_at FROM orders WHERE id = ?');
    $stmt->execute([(int) $m[1]]);
    $order = $stmt->fetch();
    if (!$order) {
        send_error(404, 'NOT_FOUND');
    }
    if ((int) $order['user_id'] !== $uid && !m4_is_admin($pdo, $uid)) {
        send_error(403, 'FORBIDDEN');
    }
    send_json(200, m4_order_shape($pdo, $order));
}

send_error(404, 'NOT_FOUND');
