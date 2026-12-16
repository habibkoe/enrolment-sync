<?php

declare(strict_types=1);

require_once __DIR__ . '/ImportHttpError.php';

final class ImportRepairs
{
    public const CONFLICT_GROUP = "reason = 'role_conflict_in_file'
        AND (json_extract(details, '$.email'), json_extract(details, '$.course_code')) = (
            SELECT json_extract(details, '$.email'), json_extract(details, '$.course_code')
            FROM rows WHERE line = ? AND reason = 'role_conflict_in_file'
        )";

    private ?PDOStatement $lookup = null;
    private ?PDOStatement $roleChoice = null;
    private ?PDOStatement $candidate = null;

    public function __construct(private readonly PDO $database)
    {
        $database->exec('
            CREATE TABLE IF NOT EXISTS repair_values (line INTEGER PRIMARY KEY, edits TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_previous (line INTEGER PRIMARY KEY, edits TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_undo (available INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_candidates (line INTEGER PRIMARY KEY, changes TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_role_choices (line INTEGER PRIMARY KEY, winner INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS repair_previous_roles (line INTEGER PRIMARY KEY, winner INTEGER NOT NULL);
        ');
    }

    public function overrideReader(): ?callable
    {
        $hasEdits = $this->database->query('SELECT 1 FROM repair_values LIMIT 1')->fetchColumn() !== false;
        $hasChoices = $this->database->query('SELECT 1 FROM repair_role_choices LIMIT 1')->fetchColumn() !== false;
        if (!$hasEdits && !$hasChoices) {
            return null;
        }
        return fn (int $line): array => [
            'values' => $hasEdits ? $this->overrides($line) : [],
            'winner' => $hasChoices ? $this->selectedRoleRow($line) : null,
        ];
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
                DELETE FROM repair_role_choices;
                INSERT INTO repair_role_choices SELECT * FROM repair_previous_roles;
                DELETE FROM repair_previous_roles;
                DELETE FROM repair_undo;
            ');
            return 0;
        }

        $this->database->exec('
            DELETE FROM repair_previous;
            INSERT INTO repair_previous SELECT * FROM repair_values;
            DELETE FROM repair_previous_roles;
            INSERT INTO repair_previous_roles SELECT * FROM repair_role_choices;
            DELETE FROM repair_undo;
            INSERT INTO repair_undo VALUES (1);
        ');
        if ($mode === 'choose_role') {
            return $this->chooseRoleRow($operation['line']);
        }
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

    private function selectedRoleRow(int $line): ?int
    {
        $this->roleChoice ??= $this->database->prepare('SELECT winner FROM repair_role_choices WHERE line = ?');
        $this->roleChoice->execute([$line]);
        $winner = $this->roleChoice->fetchColumn();
        $this->roleChoice->closeCursor();
        return $winner === false ? null : (int) $winner;
    }

    private function chooseRoleRow(int $line): int
    {
        $select = $this->database->prepare(
            "SELECT 1 FROM rows WHERE line = ? AND reason = 'role_conflict_in_file'
                AND COALESCE(json_extract(details, '$.conflict.can_choose'), 1) = 1",
        );
        $select->execute([$line]);
        if ($select->fetchColumn() === false) {
            throw new ImportHttpError('repair_unavailable', 'Choose a row that can be used from the current conflict.', 409);
        }
        $group = self::CONFLICT_GROUP;
        $this->database->prepare(
            "UPDATE repair_role_choices SET winner = ? WHERE winner IN (SELECT line FROM rows WHERE {$group})",
        )->execute([$line, $line]);
        $update = $this->database->prepare(
            "INSERT OR REPLACE INTO repair_role_choices SELECT line, ? FROM rows WHERE {$group}",
        );
        $update->execute([$line, $line]);
        return $update->rowCount() - 1;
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
