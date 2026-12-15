<?php

declare(strict_types=1);

final class Database
{
    public static function connect(): PDO
    {
        $host = getenv('DB_HOST') ?: '127.0.0.1';
        $port = getenv('DB_PORT') ?: '5432';
        $name = getenv('DB_NAME') ?: 'sync';
        $user = getenv('DB_USER') ?: 'sync';
        $password = getenv('DB_PASSWORD');

        return new PDO(
            "pgsql:host={$host};port={$port};dbname={$name};connect_timeout=2",
            $user,
            $password === false ? 'sync' : $password,
        );
    }

    public static function createSchema(PDO $database): void
    {
        $schema = file_get_contents(__DIR__ . '/../database/schema.sql');
        if ($schema === false) {
            throw new RuntimeException('Cannot read the database schema.');
        }

        $database->exec($schema);
    }

    public static function prepareEnrolmentLookup(PDO $database): ?PDOStatement
    {
        if ($database->query('SELECT 1 FROM enrolments LIMIT 1')->fetchColumn() === false) {
            return null;
        }

        return $database->prepare(<<<'SQL'
            SELECT email, first_name, last_name, course_code, role,
                to_char(starts_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS starts_at,
                to_char(ends_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS ends_at,
                status,
                to_char(source_updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS source_updated_at,
                snapshot_suspended
            FROM enrolments
            WHERE email = ? AND course_code = ?
            SQL);
    }
}
