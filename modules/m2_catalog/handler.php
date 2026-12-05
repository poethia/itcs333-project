<?php
declare(strict_types=1);

$rest = $GLOBALS['__route']['rest'] ?? '';

// Product list, search and filter
if (http_method() === 'GET' && $rest === '/products') {

    $pdo = db();

    $sql = "SELECT id, category_id, name, price, stock
            FROM products WHERE 1 = 1";

    $params = [];

    if (isset($_GET['category_id']) && $_GET['category_id'] !== '') {
        $sql .= " AND category_id = ?";
        $params[] = (int) $_GET['category_id'];
    }

    if (isset($_GET['q']) && $_GET['q'] !== '') {
        $sql .= " AND LOWER(name) LIKE ?";
        $params[] = '%' . strtolower($_GET['q']) . '%';
    }

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);

    $products = $stmt->fetchAll();

    send_json(200, ['data' => $products]);
}

// Categories
if (http_method() === 'GET' && $rest === '/categories') {

    $pdo = db();

    $stmt = $pdo->prepare(
        "SELECT id, name FROM categories"
    );

    $stmt->execute();

    $categories = $stmt->fetchAll();

    send_json(200, ['data' => $categories]);
}

// Product details
if (http_method() === 'GET' &&
    preg_match('#^/products/(\d+)$#', $rest, $matches)) {

    $id = (int) $matches[1];

    $pdo = db();

    $stmt = $pdo->prepare(
        "SELECT id, category_id, name, price, stock
         FROM products WHERE id = ?"
    );

    $stmt->execute([$id]);

    $product = $stmt->fetch();

    if (!$product) {
        send_error(404, 'NOT_FOUND');
    }

    send_json(200, $product);
}

send_error(404, 'NOT_FOUND');