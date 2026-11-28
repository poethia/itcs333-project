<?php
declare(strict_types=1);

// M1 owns authentication only. The router starts the session and loads helpers.
$rest = $GLOBALS['__route']['rest'] ?? '';
$methods = ['/register' => 'POST', '/login' => 'POST', '/logout' => 'POST', '/me' => 'GET'];
header('Cache-Control: no-store');
if (!isset($methods[$rest])) {
    send_error(404, 'NOT_FOUND');
}
if (http_method() !== $methods[$rest]) {
    header('Allow: ' . $methods[$rest]);
    send_error(405, 'METHOD_NOT_ALLOWED');
}

function m1_public_user(array $user): array
{
    return ['id' => (int) $user['id'], 'username' => $user['username'],
        'is_admin' => (int) $user['is_admin']];
}

if ($rest === '/logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $cookie = session_get_cookie_params();
        setcookie(session_name(), '', ['expires' => time() - 3600,
            'path' => $cookie['path'], 'domain' => $cookie['domain'],
            'secure' => $cookie['secure'], 'httponly' => $cookie['httponly'],
            'samesite' => $cookie['samesite'] ?? 'Lax']);
    }
    session_destroy();
    send_json(200, ['ok' => true]);
}

$pdo = db();
if ($rest === '/me') {
    if (empty($_SESSION['user_id'])) {
        send_error(401, 'AUTH_REQUIRED');
    }
    $stmt = $pdo->prepare('SELECT id, username, is_admin FROM users WHERE id = ?');
    $stmt->execute([$_SESSION['user_id']]);
    $user = $stmt->fetch();
    if (!$user) {
        $_SESSION = [];
        send_error(401, 'AUTH_REQUIRED');
    }
    send_json(200, m1_public_user($user));
}

$body = json_body();
$username = is_string($body['username'] ?? null) ? trim($body['username']) : '';
$password = is_string($body['password'] ?? null) ? $body['password'] : '';

if ($rest === '/register') {
    $fields = [];
    if ($username === '') {
        $fields['username'] = 'required';
    } elseif (mb_strlen($username, 'UTF-8') > 50) {
        $fields['username'] = 'max_length_50';
    }
    if ($password === '') {
        $fields['password'] = 'required';
    } elseif (strlen($password) > 72) {
        $fields['password'] = 'max_length_72_bytes';
    }
    $isAdmin = $body['is_admin'] ?? 0;
    if (!in_array($isAdmin, [0, 1], true)) {
        $fields['is_admin'] = 'must_be_0_or_1';
    }
    if ($fields) {
        send_error(422, 'VALIDATION', ['fields' => $fields]);
    }
    $stmt = $pdo->prepare('SELECT id FROM users WHERE username = ?');
    $stmt->execute([$username]);
    if ($stmt->fetch()) {
        send_error(409, 'USERNAME_TAKEN');
    }
    try {
        // is_admin is accepted because the frozen classroom contract specifies it.
        $id = db_insert_and_get_id($pdo, 'users', ['username' => $username,
            'password_hash' => password_hash($password, PASSWORD_BCRYPT), 'is_admin' => $isAdmin]);
    } catch (PDOException $e) {
        // Handle a second registration of the same name arriving concurrently.
        $stmt->execute([$username]);
        if ($stmt->fetch()) {
            send_error(409, 'USERNAME_TAKEN');
        }
        send_error(500, 'INTERNAL_ERROR');
    }
    send_json(201, ['id' => $id, 'username' => $username, 'is_admin' => $isAdmin]);
}

$stmt = $pdo->prepare('SELECT id, username, password_hash, is_admin FROM users WHERE username = ?');
$stmt->execute([$username]);
$user = $stmt->fetch();
if (!$user || $password === '' || strlen($password) > 72 || !password_verify($password, $user['password_hash'])) {
    send_error(401, 'INVALID_CREDENTIALS');
}
session_regenerate_id(true);
$_SESSION = ['user_id' => (int) $user['id'], 'username' => $user['username']];
$_SESSION['token'] = bin2hex(random_bytes(32));
send_json(200, array_merge(m1_public_user($user), ['token' => $_SESSION['token']]));
