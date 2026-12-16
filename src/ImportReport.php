<?php

declare(strict_types=1);

require_once __DIR__ . '/ImportRunner.php';
require_once __DIR__ . '/ImportRepairs.php';

final class ImportReport
{
    private PDO $database;
    private ?PDOStatement $insert = null;
    private ImportRepairs $repairs;

    public function __construct(string $path)
    {
        $this->database = new PDO('sqlite:' . $path);
        $this->database->exec('PRAGMA busy_timeout = 5000');
        $this->database->exec('PRAGMA cache_size = -2048');
        $this->database->exec('
            CREATE TABLE IF NOT EXISTS rows (line INTEGER PRIMARY KEY, action TEXT, reason TEXT, details TEXT);
            CREATE INDEX IF NOT EXISTS by_action ON rows (action, line);
            CREATE INDEX IF NOT EXISTS by_reason ON rows (reason, line);
            CREATE TABLE IF NOT EXISTS suspensions (email TEXT PRIMARY KEY, course_code TEXT);
            CREATE TABLE IF NOT EXISTS metadata (summary TEXT);
        ');
        $this->repairs = new ImportRepairs($this->database);
    }

    public function capture(
        PDO $database,
        string $source,
        bool $dryRun,
        ?string $course,
        ?string $token,
        ?array $operation = null,
        ?self $preview = null,
    ): int {
        $this->database->beginTransaction();
        try {
            $changed = $operation === null ? 0 : $this->repairs->change($operation);
            $this->database->exec('DELETE FROM rows; DELETE FROM suspensions; DELETE FROM metadata');
            $this->repairs->clearCandidates();
            $this->insert = $this->database->prepare('INSERT INTO rows VALUES (?, ?, ?, ?)');
            $result = (new ImportRunner())->run(
                $database,
                $source,
                $dryRun,
                'json',
                $course,
                $token,
                $this->record(...),
                fn (?string $fingerprint, ?SnapshotPlan $snapshot) => $this->complete($fingerprint, $snapshot, $dryRun),
                ($preview?->repairs ?? $this->repairs)->overrideReader(),
                $dryRun,
            );
            fclose($result);
            if ($operation !== null && in_array($operation['mode'], ['fix', 'all'], true)) {
                $this->repairs->verifySelected();
            }
            if (($operation['mode'] ?? null) === 'choose_role' && $this->rowReason($operation['line']) !== null) {
                throw new PreviewChanged('The selected role row no longer qualifies.');
            }
            $this->database->commit();
            return $changed;
        } finally {
            if ($this->database->inTransaction()) {
                $this->database->rollBack();
            }
        }
    }

    private function record(array $decision): void
    {
        ['result' => $row, 'incoming' => $incoming, 'stored' => $stored, 'field' => $field] = $decision;
        $changes = [];
        if ($row['action'] === 'update') {
            foreach ($incoming as $name => $value) {
                if ($value !== $stored[$name]) {
                    $changes[$name] = ['before' => $stored[$name], 'after' => $value];
                }
            }
        }
        $details = [
            ...$decision['identity'],
            'field' => $field,
            'changes' => $changes,
        ];
        if ($row['reason'] === 'role_conflict_in_file') {
            $details['role'] = $incoming['role'];
            $details['conflict'] = [
                ...array_intersect_key($incoming, array_flip(['status', 'starts_at', 'ends_at', 'source_updated_at'])),
                'can_choose' => $decision['can_choose'],
            ];
        }
        if ($decision['role_choice'] !== null) {
            $details['role_choice'] = $decision['role_choice'];
            $details['role'] = $incoming['role'] ?? null;
            $details['repaired'] = $row['reason'] === 'ok';
        }
        if ($decision['review'] !== null) {
            $details['edit'] = json_decode($decision['review'], true, flags: JSON_THROW_ON_ERROR);
        }
        if ($decision['repair_hint'] !== null) {
            $details['repair_hint'] = $decision['repair_hint'];
        }
        if ($decision['repair'] !== null) {
            $details['repair'] = json_decode($decision['repair'], true, flags: JSON_THROW_ON_ERROR);
            $details['repaired'] = $row['reason'] === 'ok';
        }
        if ($decision['candidate'] !== null) {
            $this->repairs->addCandidate($row['line'], $decision['candidate']);
            $details['can_fix'] = true;
        }
        $this->insert->execute([...array_values($row), json_encode($details, JSON_THROW_ON_ERROR)]);
    }

    private function complete(?string $fingerprint, ?SnapshotPlan $snapshot, bool $dryRun): void
    {
        $summary = [
            'total' => 0,
            'actions' => array_fill_keys(['create', 'update', 'unchanged', 'skip', 'conflict'], 0),
            'issues' => [],
            'token' => $dryRun ? bin2hex(random_bytes(32)) : $fingerprint,
            'fingerprint' => $fingerprint,
            'snapshot' => null,
            'repair' => [
                'eligible' => $this->repairs->eligible(),
                'can_undo' => $this->repairs->canUndo(),
                'fixed' => (int) $this->database->query(
                    "SELECT count(*) FROM rows WHERE reason = 'ok' AND json_extract(details, '$.repaired') = 1",
                )->fetchColumn(),
            ],
        ];
        $groups = $this->database->query('SELECT action, reason, count(*) AS total FROM rows GROUP BY action, reason');
        foreach ($groups->fetchAll(PDO::FETCH_ASSOC) as $group) {
            $count = (int) $group['total'];
            $summary['total'] += $count;
            $summary['actions'][$group['action']] += $count;
            if ($group['reason'] !== 'ok') {
                $summary['issues'][$group['reason']] = $count;
            }
        }
        if ($snapshot !== null) {
            $summary['snapshot'] = ['count' => $snapshot->count, 'blocked' => $snapshot->blocked, 'course' => $snapshot->course];
            $insert = $this->database->prepare('INSERT INTO suspensions VALUES (?, ?)');
            foreach ($snapshot->targets() as $target) {
                $insert->execute([$target['email'], $target['course_code']]);
            }
        }
        $this->database->prepare('INSERT INTO metadata VALUES (?)')->execute([json_encode($summary, JSON_THROW_ON_ERROR)]);
    }

    public function summary(): ?array
    {
        $value = $this->database->query('SELECT summary FROM metadata')->fetchColumn();
        return $value === false ? null : json_decode($value, true, flags: JSON_THROW_ON_ERROR);
    }

    public function rowReason(int $line): ?string
    {
        $row = $this->database->prepare('SELECT reason FROM rows WHERE line = ?');
        $row->execute([$line]);
        $reason = $row->fetchColumn();
        return $reason === false || $reason === 'ok' ? null : $reason;
    }

    public function page(int $page, string $filter, string $value): array
    {
        $limit = 50;
        if ($filter === 'suspensions') {
            $query = 'SELECT email, course_code FROM suspensions ORDER BY email LIMIT ? OFFSET ?';
            $count = 'SELECT count(*) FROM suspensions';
            $params = [];
        } else {
            $field = match ($filter) {
                'action' => 'action',
                'reason' => 'reason',
                default => null,
            };
            $where = match ($filter) {
                'ready' => " WHERE action IN ('create', 'update', 'unchanged')",
                'review' => " WHERE action NOT IN ('create', 'update', 'unchanged')",
                'fixed' => " WHERE reason = 'ok' AND json_extract(details, '$.repaired') = 1",
                'related' => ' WHERE ' . ImportRepairs::CONFLICT_GROUP,
                default => $field === null ? '' : " WHERE {$field} = ?",
            };
            $query = "SELECT * FROM rows{$where} ORDER BY line LIMIT ? OFFSET ?";
            $count = "SELECT count(*) FROM rows{$where}";
            $params = $field === null && $filter !== 'related' ? [] : [$value];
        }
        $total = $this->database->prepare($count);
        $total->execute($params);
        $rows = $this->database->prepare($query);
        if ($params !== []) {
            $rows->bindValue(1, $value);
        }
        $rows->bindValue(count($params) + 1, $limit, PDO::PARAM_INT);
        $rows->bindValue(count($params) + 2, ($page - 1) * $limit, PDO::PARAM_INT);
        $rows->execute();
        return [
            'page' => $page,
            'pages' => max(1, (int) ceil((int) $total->fetchColumn() / $limit)),
            'rows' => array_map(static function (array $row): array {
                if (isset($row['details'])) {
                    $details = json_decode($row['details'], true, flags: JSON_THROW_ON_ERROR);
                    unset($row['details']);
                    return $row + $details;
                }
                return $row;
            }, $rows->fetchAll(PDO::FETCH_ASSOC)),
        ];
    }

    public function rejects(string $source, $stream, self $preview): void
    {
        $issues = $this->database->query(
            "SELECT line, reason FROM rows WHERE action = 'conflict'
                OR (action = 'skip' AND reason NOT IN ('duplicate_in_file', 'stale_source', 'role_conflict_resolved'))
                ORDER BY line",
        );
        $next = $issues->fetch(PDO::FETCH_ASSOC);
        $columns = 0;
        $fields = [];
        foreach ((new CsvRecords())->read($source) as $line => $record) {
            if ($line === 0) {
                $columns = count($record);
                $keys = array_map(static fn ($name): string => strtolower(trim($name ?? '')), $record);
                $fields = array_flip($keys);
                $metadata = ['sync_reject_line', 'sync_reject_reason'];
                foreach ($metadata as &$name) {
                    while (in_array($name, $keys, true)) {
                        $name .= '_';
                    }
                }
                unset($name);
                fputcsv($stream, [...array_map(self::spreadsheetText(...), $record), ...$metadata], ',', '"', '');
            } elseif ($next !== false && $line === (int) $next['line']) {
                $record = array_pad($record, $columns, '');
                foreach ($preview->repairs->overrides($line) as $field => $override) {
                    $record[$fields[$field]] = $override['value'];
                }
                $record = array_map(self::spreadsheetText(...), $record);
                fputcsv($stream, [...$record, $line, $next['reason']], ',', '"', '');
                $next = $issues->fetch(PDO::FETCH_ASSOC);
            }
            if ($next === false) {
                break;
            }
        }
    }

    private static function spreadsheetText(?string $cell): string
    {
        $cell ??= '';
        return preg_match('/\A(?:[\t\r\n]|\s*[=+@\-＝＋＠－])/u', $cell) === 1 ? "'" . $cell : $cell;
    }
}
