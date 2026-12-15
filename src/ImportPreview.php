<?php

declare(strict_types=1);

require_once __DIR__ . '/CsvInputError.php';
require_once __DIR__ . '/CsvRecords.php';
require_once __DIR__ . '/EnrolmentRow.php';

final class ImportPreview
{
    public function build(string $path, ?PDOStatement $lookup = null): Generator
    {
        $stage = $this->prepare($path);

        return $this->results($stage, $lookup);
    }

    public function prepare(string $path): PDO
    {
        // An empty SQLite filename creates a private temporary database on disk.
        $stage = new PDO('sqlite:');
        $stage->exec('PRAGMA temp_store = FILE');
        $stage->exec('PRAGMA cache_size = -2048');
        $stage->exec('CREATE TABLE rows (
            line INTEGER PRIMARY KEY,
            reason TEXT NOT NULL,
            email TEXT,
            course TEXT,
            role TEXT,
            updated_at TEXT,
            payload TEXT,
            field TEXT
        )');

        $this->stage($stage, $path);

        return $stage;
    }

    private function results(PDO $stage, ?PDOStatement $lookup): Generator
    {
        foreach ($this->details($stage, $lookup) as $decision) {
            yield $decision['result'];
        }
    }

    private function stage(PDO $stage, string $path): void
    {
        $records = (new CsvRecords())->read($path);
        if (!$records->valid()) {
            throw new CsvInputError('csv_header_required', 'The CSV must start with a header.');
        }

        $header = array_map(static fn ($field): string => strtolower(trim($field ?? '')), $records->current());
        if (count(array_unique($header)) !== count($header) || array_diff(EnrolmentRow::FIELDS, $header)) {
            throw new CsvInputError('csv_header_invalid', 'The CSV header has missing or duplicate columns.');
        }

        $validator = new EnrolmentRow();
        $columns = array_flip($header);
        $insert = $stage->prepare('INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
        $stage->beginTransaction();

        for ($records->next(); $records->valid(); $records->next()) {
            $values = $records->current();
            if (count($values) > count($header)) {
                throw new CsvInputError('csv_extra_fields', 'Too many fields on CSV data row ' . $records->key() . '.', ['record' => $records->key()]);
            }

            $row = [];
            foreach (EnrolmentRow::FIELDS as $field) {
                $row[$field] = $values[$columns[$field]] ?? '';
            }

            ['row' => $valid, 'reason' => $reason, 'field' => $invalidField] = $validator->validate($row);
            $insert->execute([
                $records->key(),
                $reason,
                $valid['email'] ?? null,
                $valid['course_code'] ?? null,
                $valid['role'] ?? null,
                $valid['source_updated_at'] ?? null,
                $valid === null ? null : json_encode($valid, JSON_THROW_ON_ERROR),
                $invalidField,
            ]);
        }

        $stage->exec("CREATE INDEX valid_identity ON rows (email, course) WHERE reason = 'ok'");
        $stage->commit();
    }

    public function details(PDO $stage, ?PDOStatement $lookup): Generator
    {
        $rows = $stage->query("
            WITH identities AS (
                SELECT email, course, MIN(line) AS first_line, MIN(role) <> MAX(role) AS role_conflict
                FROM rows
                WHERE reason = 'ok'
                GROUP BY email, course
            )
            SELECT rows.*, identities.first_line, identities.role_conflict, first.updated_at AS first_updated_at
            FROM rows
            LEFT JOIN identities ON identities.email = rows.email AND identities.course = rows.course
            LEFT JOIN rows AS first ON first.line = identities.first_line
            ORDER BY rows.line
        ");

        while (($entry = $rows->fetch(PDO::FETCH_ASSOC)) !== false) {
            $incoming = $entry['payload'] === null ? null : json_decode(
                $entry['payload'],
                true,
                flags: JSON_THROW_ON_ERROR,
            );
            [$action, $reason, $stored] = $this->classifyRow($entry, $incoming, $lookup);
            yield [
                'result' => ['line' => (int) $entry['line'], 'action' => $action, 'reason' => $reason],
                'incoming' => $incoming,
                'stored' => $stored,
                'field' => $entry['field'],
            ];
        }
    }

    private function classifyRow(array $entry, ?array $incoming, ?PDOStatement $lookup): array
    {
        if ($entry['reason'] !== 'ok') {
            return ['skip', $entry['reason'], null];
        }
        if ($entry['role_conflict']) {
            return ['conflict', 'role_conflict_in_file', null];
        }
        if ($entry['line'] !== $entry['first_line']) {
            $reason = $entry['updated_at'] < $entry['first_updated_at'] ? 'stale_source' : 'duplicate_in_file';
            return ['skip', $reason, null];
        }
        if ($lookup === null) {
            return ['create', 'ok', null];
        }

        $lookup->execute([$entry['email'], $entry['course']]);
        $stored = $lookup->fetch(PDO::FETCH_ASSOC);
        if ($stored === false) {
            return ['create', 'ok', null];
        }

        $snapshotSuspended = $stored['snapshot_suspended'];
        $storedData = array_intersect_key($stored, array_flip(EnrolmentRow::FIELDS));
        if ($incoming === $storedData) {
            return ['unchanged', 'ok', $stored];
        }
        if ($incoming['source_updated_at'] > $stored['source_updated_at']) {
            return ['update', 'ok', $stored];
        }
        if ($snapshotSuspended && $incoming === array_replace($storedData, ['status' => 'active'])) {
            return ['update', 'ok', $stored];
        }
        return ['skip', 'stale_source', $stored];
    }
}
