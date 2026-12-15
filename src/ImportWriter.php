<?php

declare(strict_types=1);

final class ImportWriter
{
    public static function apply(PDO $database, iterable $rows): void
    {
        $statement = $database->prepare(<<<'SQL'
            INSERT INTO enrolments (email, first_name, last_name, course_code, role,
                starts_at, ends_at, status, source_updated_at)
            SELECT email, first_name, last_name, course_code, role, starts_at, ends_at, status, source_updated_at
            FROM json_to_recordset(CAST(? AS json)) AS incoming(
                email text, first_name text, last_name text, course_code text, role text,
                starts_at timestamptz, ends_at timestamptz, status text, source_updated_at timestamptz
            )
            ON CONFLICT (email, course_code) DO UPDATE SET
                first_name = EXCLUDED.first_name,
                last_name = EXCLUDED.last_name,
                role = EXCLUDED.role,
                starts_at = EXCLUDED.starts_at,
                ends_at = EXCLUDED.ends_at,
                status = EXCLUDED.status,
                source_updated_at = EXCLUDED.source_updated_at,
                snapshot_suspended = FALSE
            WHERE enrolments.source_updated_at < EXCLUDED.source_updated_at
                OR (
                    enrolments.snapshot_suspended
                    AND EXCLUDED.status = 'active'
                    AND (enrolments.source_updated_at, enrolments.first_name, enrolments.last_name,
                        enrolments.role, enrolments.starts_at, enrolments.ends_at)
                    = (EXCLUDED.source_updated_at, EXCLUDED.first_name, EXCLUDED.last_name,
                        EXCLUDED.role, EXCLUDED.starts_at, EXCLUDED.ends_at)
                )
            SQL);

        self::executeBatches($statement, $rows);
    }

    public static function suspend(PDO $database, SnapshotPlan $snapshot): void
    {
        $statement = $database->prepare(<<<'SQL'
            UPDATE enrolments AS stored SET status = 'suspended', snapshot_suspended = TRUE
            FROM json_to_recordset(CAST(? AS json)) AS target(email text, course_code text)
            WHERE stored.email = target.email AND stored.course_code = target.course_code AND stored.status = 'active'
            SQL);

        self::executeBatches($statement, $snapshot->targets());
    }

    private static function executeBatches(PDOStatement $statement, iterable $rows): void
    {
        $batch = [];
        $bytes = 0;
        foreach ($rows as $row) {
            $encoded = json_encode($row, JSON_THROW_ON_ERROR);
            $batch[] = $encoded;
            $bytes += strlen($encoded);
            if (count($batch) === 500 || $bytes >= 1048576) {
                self::execute($statement, $batch);
                $batch = [];
                $bytes = 0;
            }
        }
        if ($batch !== []) {
            self::execute($statement, $batch);
        }
    }

    private static function execute(PDOStatement $statement, array $batch): void
    {
        $statement->execute(['[' . implode(',', $batch) . ']']);
        if ($statement->rowCount() !== count($batch)) {
            throw new RuntimeException('Stored data changed during apply. Generate a new preview and try again.');
        }
    }
}
