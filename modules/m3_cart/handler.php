<?php
declare(strict_types=1);

// M3 owns cart_items. Product reads follow the provided M3 reference data model.
// Other modules' PHP files are never included here.
$rest = rtrim($GLOBALS['__route']['rest'] ?? '', '/');
$method = http_method();
header('Cache-Control: no-store');
if (empty($_SESSION['user_id'])) {
    send_error(401, 'AUTH_REQUIRED');
}
$userId = (int) $_SESSION['user_id'];
$pdo = db();

function cart_line(array $row): array
{
    $quantity = (int) $row['qty'];
    $price = (float) $row['price'];
    return ['id' => (int) $row['id'], 'product_id' => (int) $row['product_id'],
        'qty' => $quantity, 'unit_price' => $price,
        'subtotal' => round($quantity * $price, 2)];
}

function cart_positive_integer($value): bool
{
    return is_int($value) && $value >= 1;
}

if ($rest === '' && $method === 'GET') {
    $query = $pdo->prepare('SELECT c.id, c.product_id, c.qty, p.price
        FROM cart_items c JOIN products p ON p.id = c.product_id
        WHERE c.user_id = ? ORDER BY c.id');
    $query->execute([$userId]);
    $lines = array_map('cart_line', $query->fetchAll());
    send_json(200, ['data' => $lines, 'total' => round(array_sum(array_column($lines, 'subtotal')), 2)]);
}

if ($rest === '' && $method === 'POST') {
    $body = json_body();
    $fields = [];
    if (!cart_positive_integer($body['product_id'] ?? null)) {
        $fields['product_id'] = 'must be a positive integer';
    }
    if (!cart_positive_integer($body['qty'] ?? null)) {
        $fields['qty'] = 'must be >= 1';
    }
    if ($fields) send_error(422, 'VALIDATION', ['fields' => $fields]);
    $productId = $body['product_id'];
    $qty = $body['qty'];
    $query = $pdo->prepare('SELECT id, price FROM products WHERE id = ?');
    $query->execute([$productId]);
    $product = $query->fetch();
    if (!$product) send_error(404, 'PRODUCT_NOT_FOUND');
    // Each POST creates a line, as in the provided contract/reference.
    $id = db_insert_and_get_id($pdo, 'cart_items', [
        'user_id' => $userId, 'product_id' => $productId, 'qty' => $qty]);
    send_json(201, cart_line(['id' => $id, 'product_id' => $productId,
        'qty' => $qty, 'price' => $product['price']]));
}

if (preg_match('#^/([0-9]+)$#', $rest, $matches)) {
    $id = (int) $matches[1];
    if ($method === 'DELETE') {
        $query = $pdo->prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?');
        $query->execute([$id, $userId]);
        if ($query->rowCount() === 0) send_error(404, 'NOT_FOUND');
        send_json(200, ['deleted' => true]);
    }
    if ($method === 'PATCH') {
        $body = json_body();
        if (!cart_positive_integer($body['qty'] ?? null)) {
            send_error(422, 'VALIDATION', ['fields' => ['qty' => 'must be >= 1']]);
        }
        $query = $pdo->prepare('SELECT c.id, c.product_id, c.qty, p.price
            FROM cart_items c JOIN products p ON p.id = c.product_id
            WHERE c.id = ? AND c.user_id = ?');
        $query->execute([$id, $userId]);
        $row = $query->fetch();
        if (!$row) send_error(404, 'NOT_FOUND');
        $update = $pdo->prepare('UPDATE cart_items SET qty = ? WHERE id = ? AND user_id = ?');
        $update->execute([$body['qty'], $id, $userId]);
        $row['qty'] = $body['qty'];
        send_json(200, cart_line($row));
    }
}
send_error(404, 'NOT_FOUND');
