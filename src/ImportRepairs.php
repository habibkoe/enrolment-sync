<?php

declare(strict_types=1);

require_once __DIR__ . '/ImportHttpError.php';

final class ImportRepairs
{
    private ?PDOStatement $lookup = null;
    private ?PDOStatement $candidate = null;

    public function __construct(private readonly PDO $database)
    {
        $database->exec('
            CREATE TABLE IF NOT EXISTS repair_values (line INTEGER PRIMARY KEY, edits TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_previous (line INTEGER PRIMARY KEY, edits TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_undo (available INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_candidates (line INTEGER PRIMARY KEY, changes TEXT NOT NULL);
        ');
    }

    public function overrideReader(): ?callable
    {
        if ($this->database->query('SELECT 1 FROM repair_values LIMIT 1')->fetchColumn() === false) {
            return null;
        }
        return $this->overrides(...);
    }

    public function overrides(int $line): array
    {
        $this->lookup ??= $this->database->prepare('SELECT edits FROM repair_values WHERE line = ?');
        $this->lookup->execute([$line]);
        $edits = $this->lookup->fetchColumn();
        $this->lookup->closeCursor();
        return $edits === false ? [] : json_decode($edits, true, flags: JSON_THROW_ON_ERROR);
    }

    public function change(array $operation): int
    {
        $mode = $operation['mode'];
        if ($mode === 'undo') {
            if (!$this->canUndo()) {
                throw new ImportHttpError('repair_unavailable', 'There is no repair to undo.', 409);
            }
            $this->database->exec('
                DELETE FROM repair_values;
                INSERT INTO repair_values SELECT * FROM repair_previous;
                DELETE FROM repair_previous;
                DELETE FROM repair_undo;
            ');
            return 0;
        }

        $this->database->exec('
            DELETE FROM repair_previous;
            INSERT INTO repair_previous SELECT * FROM repair_values;
            DELETE FROM repair_undo;
            INSERT INTO repair_undo VALUES (1);
        ');
        if ($mode === 'edit') {
            $line = $operation['line'];
            $field = $operation['field'];
            $select = $this->database->prepare('SELECT details FROM rows WHERE line = ?');
            $select->execute([$line]);
            $details = $select->fetchColumn();
            $editable = $details === false ? [] : (json_decode($details, true, flags: JSON_THROW_ON_ERROR)['edit'] ?? []);
            if (!array_key_exists($field, $editable) || $editable[$field] === $operation['value']) {
                throw new ImportHttpError('repair_unavailable', 'Review the current row before editing it.', 409);
            }
            $this->save($line, [$field => $operation['value']], 'manual');
            return 1;
        }

        $this->database->exec('CREATE TEMP TABLE IF NOT EXISTS repair_selected (line INTEGER PRIMARY KEY); DELETE FROM repair_selected');
        if ($mode === 'fix') {
            $select = $this->database->prepare('INSERT INTO repair_selected SELECT line FROM repair_candidates WHERE line = ?');
            $select->execute([$operation['line']]);
            $count = $select->rowCount();
        } else {
            $count = $this->database->exec('INSERT INTO repair_selected SELECT line FROM repair_candidates');
        }
        if ($count === 0) {
            throw new ImportHttpError('repair_unavailable', 'There are no eligible rows to fix.', 409);
        }
        $selected = $this->database->query('SELECT line, changes FROM repair_selected JOIN repair_candidates USING (line) ORDER BY line');
        while ($row = $selected->fetch(PDO::FETCH_ASSOC)) {
            $this->save((int) $row['line'], json_decode($row['changes'], true, flags: JSON_THROW_ON_ERROR), 'auto');
        }
        return $count;
    }

    public function verifySelected(): void
    {
        $blocked = $this->database->query("SELECT 1 FROM repair_selected JOIN rows USING (line) WHERE reason <> 'ok' LIMIT 1");
        if ($blocked->fetchColumn() !== false) {
            throw new PreviewChanged('An eligible row changed since the last preview.');
        }
    }

    private function save(int $line, array $changes, string $kind): void
    {
        $edits = $this->overrides($line);
        foreach ($changes as $field => $value) {
            $edits[$field] = ['value' => $value, 'kind' => $kind];
        }
        $this->database->prepare('INSERT OR REPLACE INTO repair_values VALUES (?, ?)')
            ->execute([$line, json_encode($edits, JSON_THROW_ON_ERROR)]);
    }

    public function clearCandidates(): void
    {
        $this->database->exec('DELETE FROM repair_candidates');
    }

    public function addCandidate(int $line, string $changes): void
    {
        $this->candidate ??= $this->database->prepare('INSERT INTO repair_candidates VALUES (?, ?)');
        $this->candidate->execute([$line, $changes]);
    }

    public function canUndo(): bool
    {
        return $this->database->query('SELECT 1 FROM repair_undo')->fetchColumn() !== false;
    }

    public function eligible(): int
    {
        return (int) $this->database->query('SELECT count(*) FROM repair_candidates')->fetchColumn();
    }
}
