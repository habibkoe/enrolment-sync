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

    public function prepare(string $path, ?callable $overrides = null, bool $inspectRepairs = false): PDO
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
            field TEXT,
            review TEXT,
            repair TEXT,
            role_choice INTEGER
        );
        CREATE TABLE candidates (line INTEGER PRIMARY KEY, email TEXT, course TEXT, payload TEXT, changes TEXT)');

        $this->stage($stage, $path, $overrides, $inspectRepairs);

        return $stage;
    }

    private function results(PDO $stage, ?PDOStatement $lookup): Generator
    {
        foreach ($this->details($stage, $lookup) as $decision) {
            yield $decision['result'];
        }
    }

    private function stage(PDO $stage, string $path, ?callable $overrides, bool $inspectRepairs): void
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
        $insert = $stage->prepare('INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $candidate = $stage->prepare('INSERT INTO candidates VALUES (?, ?, ?, ?, ?)');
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

            $line = $records->key();
            $override = $overrides === null ? ['values' => [], 'winner' => null] : $overrides($line);
            $repair = [];
            foreach ($override['values'] as $field => $edit) {
                if ($row[$field] !== $edit['value']) {
                    $repair[$field] = ['before' => $row[$field], 'after' => $edit['value'], 'kind' => $edit['kind']];
                }
                $row[$field] = $edit['value'];
            }
            ['row' => $valid, 'reason' => $reason, 'field' => $invalidField] = $validator->validate($row);
            $review = null;
            if ($inspectRepairs && $valid === null) {
                $fields = $reason === 'ends_before_start' ? ['starts_at', 'ends_at'] : [$invalidField];
                $review = array_intersect_key($row, array_flip($fields));
                $changes = $validator->repairValues($row);
                if ($changes !== []) {
                    $proposed = $validator->validate(array_replace($row, $changes))['row'];
                    if ($proposed !== null) {
                        $candidate->execute([
                            $line, $proposed['email'], $proposed['course_code'],
                            json_encode($proposed, JSON_THROW_ON_ERROR),
                            json_encode($changes, JSON_THROW_ON_ERROR),
                        ]);
                    }
                }
            }
            $insert->execute([
                $line,
                $reason,
                $valid['email'] ?? ($inspectRepairs && $row['email'] !== '' ? $row['email'] : null),
                $valid['course_code'] ?? ($inspectRepairs && $row['course_code'] !== '' ? $row['course_code'] : null),
                $valid['role'] ?? null,
                $valid['source_updated_at'] ?? null,
                $valid === null ? null : json_encode($valid, JSON_THROW_ON_ERROR),
                $invalidField,
                $review === null ? null : json_encode($review, JSON_THROW_ON_ERROR),
                $repair === [] ? null : json_encode($repair, JSON_THROW_ON_ERROR),
                $override['winner'],
            ]);
        }

        $stage->exec("CREATE INDEX valid_identity ON rows (email, course) WHERE reason = 'ok'");
        $stage->exec('CREATE INDEX candidate_identity ON candidates (email, course)');
        $stage->commit();
    }

    public function details(PDO $stage, ?PDOStatement $lookup, bool $inspectRepairs = false): Generator
    {
        $rows = $stage->query("
            WITH identities AS (
                SELECT email, course, MIN(line) AS first_line, MIN(role) <> MAX(role) AS role_conflict
                FROM rows
                WHERE reason = 'ok' AND (role_choice IS NULL OR role_choice = line)
                GROUP BY email, course
            )
            SELECT rows.*, identities.first_line, identities.role_conflict, first.updated_at AS first_updated_at,
                proposed.payload AS candidate_payload, proposed.changes AS candidate_changes,
                CASE WHEN proposed.line IS NOT NULL THEN (
                    EXISTS (SELECT 1 FROM rows AS valid WHERE valid.reason = 'ok'
                        AND valid.email = proposed.email AND valid.course = proposed.course
                        AND (valid.role_choice IS NULL OR valid.role_choice = valid.line))
                    OR EXISTS (SELECT 1 FROM candidates AS other WHERE other.email = proposed.email
                        AND other.course = proposed.course AND other.line <> proposed.line)
                ) ELSE 0 END AS candidate_collision
            FROM rows
            LEFT JOIN identities ON identities.email = rows.email AND identities.course = rows.course
            LEFT JOIN rows AS first ON first.line = identities.first_line
            LEFT JOIN candidates AS proposed ON proposed.line = rows.line
            ORDER BY rows.line
        ");

        while (($entry = $rows->fetch(PDO::FETCH_ASSOC)) !== false) {
            $incoming = $entry['payload'] === null ? null : json_decode(
                $entry['payload'],
                true,
                flags: JSON_THROW_ON_ERROR,
            );
            [$action, $reason, $stored] = $this->classifyRow($entry, $incoming, $lookup);
            $canChoose = null;
            if ($inspectRepairs && $reason === 'role_conflict_in_file') {
                $single = array_replace($entry, ['role_conflict' => false, 'first_line' => $entry['line']]);
                [, $choiceReason] = $this->classifyRow($single, $incoming, $lookup);
                $canChoose = $choiceReason === 'ok';
            }
            $candidate = null;
            $hint = null;
            if ($entry['candidate_payload'] !== null) {
                if ($entry['candidate_collision']) {
                    $hint = 'collision';
                } else {
                    $proposed = json_decode($entry['candidate_payload'], true, flags: JSON_THROW_ON_ERROR);
                    $hypothetical = [
                        'line' => $entry['line'], 'first_line' => $entry['line'], 'reason' => 'ok',
                        'role_conflict' => false, 'email' => $proposed['email'], 'course' => $proposed['course_code'],
                    ];
                    [, $outcome] = $this->classifyRow($hypothetical, $proposed, $lookup);
                    if ($outcome === 'ok') {
                        $candidate = $entry['candidate_changes'];
                    } else {
                        $hint = 'stale';
                    }
                }
            }
            yield [
                'result' => ['line' => (int) $entry['line'], 'action' => $action, 'reason' => $reason],
                'incoming' => $incoming,
                'stored' => $stored,
                'field' => $entry['field'],
                'review' => $entry['review'],
                'repair' => $entry['repair'],
                'candidate' => $candidate,
                'repair_hint' => $hint,
                'identity' => ['email' => $entry['email'], 'course_code' => $entry['course']],
                'role_choice' => $entry['role_choice'],
                'can_choose' => $canChoose,
            ];
        }
    }

    private function classifyRow(array $entry, ?array $incoming, ?PDOStatement $lookup): array
    {
        if ($entry['reason'] !== 'ok') {
            return ['skip', $entry['reason'], null];
        }
        if (isset($entry['role_choice']) && $entry['role_choice'] !== $entry['line']) {
            return ['skip', 'role_conflict_resolved', null];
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
