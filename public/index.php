<?php

declare(strict_types=1);

require __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/ImportApi.php';
require_once __DIR__ . '/../src/ImportHttpError.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
if ($path !== '/api/health') {
    try {
        (new ImportApi())->handle((string) $path, $_SERVER['REQUEST_METHOD']);
    } catch (ImportHttpError $error) {
        ImportApi::respond(['error' => $error->getMessage()], $error->status);
    } catch (PDOException) {
        ImportApi::respond(['error' => 'The import service is unavailable. Check PostgreSQL and temporary storage.'], 503);
    } catch (RuntimeException $error) {
        ImportApi::respond(['error' => $error->getMessage()], 422);
    } catch (Throwable) {
        ImportApi::respond(['error' => 'An unexpected import error occurred.'], 500);
    }
    return;
}

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    header('Allow: GET');
    http_response_code(405);
    echo json_encode(['status' => 'method_not_allowed']);
    return;
}

try {
    Database::connect()->query('SELECT 1');
    echo json_encode(['status' => 'ready']);
} catch (PDOException) {
    http_response_code(503);
    echo json_encode(['status' => 'database_unavailable']);
}
