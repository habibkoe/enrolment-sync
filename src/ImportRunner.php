<?php

declare(strict_types=1);

require_once __DIR__ . '/Database.php';
require_once __DIR__ . '/ImportPreview.php';
require_once __DIR__ . '/ImportWriter.php';
require_once __DIR__ . '/PreviewChanged.php';
require_once __DIR__ . '/PreviewOutput.php';
require_once __DIR__ . '/SnapshotPlan.php';

final class ImportRunner
{
    public function run(
        PDO $database,
        string $path,
        bool $dryRun,
        string $format,
        ?string $snapshotCourse,
        ?string $previewToken,
        ?callable $record = null,
        ?callable $complete = null,
        ?callable $overrides = null,
        bool $inspectRepairs = false,
    ): mixed {
        $preview = new ImportPreview();
        $stage = $preview->prepare($path, $overrides, $inspectRepairs);
        $result = tmpfile();
        $changes = $dryRun ? null : tmpfile();
        if ($result === false || $changes === false) {
            throw new RuntimeException('Cannot create temporary import files.');
        }

        $database->beginTransaction();
        try {
            if ($dryRun) {
                $database->exec('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
            } else {
                // Serialize writers before they classify rows against the current database.
                $database->exec('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
                $database->query('SELECT pg_advisory_xact_lock(37821655, 1)')->closeCursor();
            }

            $lookup = Database::prepareEnrolmentLookup($database);
            $hash = $snapshotCourse !== null || $previewToken !== null || $complete !== null ? hash_init('sha256') : null;
            if ($hash !== null) {
                hash_update($hash, $snapshotCourse . "\n");
            }

            $allowed = true;
            $count = 0;
            $results = (static function () use (
                $preview, $stage, $lookup, $changes, $hash, $snapshotCourse, $record, $inspectRepairs, &$allowed, &$count,
            ): Generator {
                foreach ($preview->details($stage, $lookup, $inspectRepairs) as $decision) {
                    ++$count;
                    ['result' => $row, 'incoming' => $incoming] = $decision;
                    if ($record !== null) {
                        $record($decision);
                    }
                    if ($hash !== null) {
                        if ($snapshotCourse !== null) {
                            $allowed = $allowed && $incoming !== null
                                && $incoming['course_code'] === $snapshotCourse
                                && $row['action'] !== 'conflict';
                        }
                        $fingerprint = array_intersect_key($decision, array_flip(['result', 'incoming', 'stored', 'field']));
                        hash_update($hash, json_encode($fingerprint, JSON_THROW_ON_ERROR) . "\n");
                    }
                    if ($changes !== null && in_array($row['action'], ['create', 'update'], true)) {
                        PreviewOutput::append($changes, json_encode($incoming, JSON_THROW_ON_ERROR) . "\n");
                    }
                    yield $row;
                }
            })();

            $snapshot = null;
            $snapshotOutput = $snapshotCourse === null ? null : static function ($stream) use (
                $database,
                $stage,
                $snapshotCourse,
                $hash,
                $format,
                $dryRun,
                &$allowed,
                &$count,
                &$snapshot,
            ): void {
                $snapshot = SnapshotPlan::inspect($database, $stage, $snapshotCourse, $allowed && $count > 0, $hash);
                $snapshot->write($stream, $format, $dryRun);
            };

            PreviewOutput::write($result, $results, $format, $snapshotOutput);
            $token = $snapshot === null ? ($hash === null ? null : hash_final($hash)) : $snapshot->token;
            if (!$dryRun && ($snapshot?->blocked || ($previewToken !== null && ($token === null || !hash_equals($token, $previewToken))))) {
                throw new PreviewChanged('The import preview is out of date or cannot be confirmed. Review a fresh preview.');
            }
            if ($complete !== null) {
                $complete($token, $snapshot);
            }
            if ($changes !== null) {
                ImportWriter::apply($database, self::readChanges($changes));
                if ($snapshot !== null) {
                    ImportWriter::suspend($database, $snapshot);
                }
            }
            $database->commit();
            rewind($result);
            return $result;
        } finally {
            if (is_resource($changes)) {
                fclose($changes);
            }
            if ($database->inTransaction()) {
                $database->rollBack();
            }
        }
    }

    private static function readChanges($stream): Generator
    {
        rewind($stream);
        while (($line = fgets($stream)) !== false) {
            yield json_decode($line, true, flags: JSON_THROW_ON_ERROR);
        }
    }
}
