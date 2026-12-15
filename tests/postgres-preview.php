<?php

declare(strict_types=1);

require_once __DIR__ . '/../src/Database.php';
require_once __DIR__ . '/../src/CsvRecords.php';
require_once __DIR__ . '/../src/EnrolmentRow.php';

function cli(string ...$arguments): array
{
    return finishCli(startCli(...$arguments));
}

function startCli(string ...$arguments): array
{
    $process = proc_open(
        [PHP_BINARY, 'bin/sync', ...$arguments],
        [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
        $pipes,
        dirname(__DIR__),
    );
    if (!is_resource($process)) {
        throw new RuntimeException('Could not start the CLI.');
    }

    return [$process, $pipes];
}

function finishCli(array $running): array
{
    [$process, $pipes] = $running;
    $stdout = stream_get_contents($pipes[1]);
    $stderr = stream_get_contents($pipes[2]);
    fclose($pipes[1]);
    fclose($pipes[2]);

    return [proc_close($process), $stdout, $stderr];
}

function check(bool $condition, string $message): void
{
    if (!$condition) {
        throw new RuntimeException($message);
    }
}

function fixture(string $email, string $course = 'SCOPE', string $timestamp = '2026-02-01T08:00'): array
{
    return [$email, 'Test', 'Person', $course, 'student', '2026-03-01T09:00', '2026-04-20T12:00', 'active', $timestamp];
}

function csvFixture(array $rows, array &$files): string
{
    $path = tempnam(sys_get_temp_dir(), 'apply-test-');
    if ($path === false) {
        throw new RuntimeException('Could not create a test file.');
    }
    $files[] = $path;
    $file = fopen($path, 'wb');
    try {
        fputcsv($file, EnrolmentRow::FIELDS, ',', '"', '');
        foreach ($rows as $row) {
            fputcsv($file, $row, ',', '"', '');
        }
    } finally {
        fclose($file);
    }
    return $path;
}

function importJson(string $path, string ...$options): array
{
    [$code, $out, $err] = cli('import', '--file', $path, '--format=json', ...$options);
    check($code === 0 && $err === '', 'Import failed: ' . $err);
    return json_decode($out, true, flags: JSON_THROW_ON_ERROR);
}

$database = Database::connect();
$schema = 'preview_test_' . bin2hex(random_bytes(8));
$originalOptions = getenv('PGOPTIONS');
$database->exec("CREATE SCHEMA {$schema}");
$files = [];

try {
    $database->exec("SET search_path TO {$schema}");
    putenv('PGOPTIONS=' . trim(($originalOptions ?: '') . " -c search_path={$schema}"));

    check(cli('create-schema')[0] === 0, 'create-schema failed.');
    check(cli('create-schema')[0] === 0, 'Repeated create-schema failed.');

    $file = 'sample/enrolments_sample.csv';
    $arguments = ['import', '--file', $file, '--dry-run', '--format=json'];
    [$code, $stdout, $stderr] = cli(...$arguments);
    check($code === 0 && $stderr === '', 'Empty database preview failed: ' . $stderr);
    $empty = json_decode($stdout, true, flags: JSON_THROW_ON_ERROR);
    check(count($empty['rows']) === 36 && $empty['rows'][0] === ['line' => 1, 'action' => 'create', 'reason' => 'ok'], 'Unexpected empty-database JSON.');
    check((int) $database->query('SELECT count(*) FROM enrolments')->fetchColumn() === 0, 'Dry-run created rows.');

    $insert = $database->prepare('INSERT INTO enrolments VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $records = (new CsvRecords())->read(dirname(__DIR__) . '/' . $file);
    $validator = new EnrolmentRow();
    $records->rewind();
    for ($line = 1; $line <= 3; $line++) {
        $records->next();
        $data = array_combine(EnrolmentRow::FIELDS, array_slice($records->current(), 0, count(EnrolmentRow::FIELDS)));
        $row = $validator->validate($data)['row'];
        if ($line === 2) {
            $row['source_updated_at'] = '2026-03-01T00:00:00.000000Z';
        }
        if ($line === 3) {
            $row['source_updated_at'] = '2026-02-01T00:00:00.000000Z';
        }
        $insert->execute(array_values($row));
    }

    $query = 'SELECT * FROM enrolments ORDER BY email, course_code';
    $before = $database->query($query)->fetchAll(PDO::FETCH_ASSOC);
    [$code, $stdout, $stderr] = cli(...$arguments);
    check($code === 0 && $stderr === '', 'Loaded database preview failed: ' . $stderr);
    $loaded = json_decode($stdout, true, flags: JSON_THROW_ON_ERROR)['rows'];
    check(array_slice($loaded, 0, 3) === [
        ['line' => 1, 'action' => 'unchanged', 'reason' => 'ok'],
        ['line' => 2, 'action' => 'skip', 'reason' => 'stale_source'],
        ['line' => 3, 'action' => 'update', 'reason' => 'ok'],
    ], 'Wrong decisions against stored versions.');
    check($before === $database->query($query)->fetchAll(PDO::FETCH_ASSOC), 'Dry-run changed stored rows.');

    [$code, $stdout, $stderr] = cli('import', '--file', $file, '--format=bad');
    check($code !== 0 && $stdout === '' && $stderr !== '', 'Invalid arguments should fail on stderr.');
    echo "PostgreSQL schema, exact CLI shape, stored versions, and read-only dry-run verified.\n";

    $first = importJson($file)['rows'];
    check($first === $loaded, 'Apply differed from the preceding dry-run.');
    $again = array_count_values(array_column(importJson($file)['rows'], 'action'));
    check($again === ['unchanged' => 31, 'skip' => 3, 'conflict' => 2], 'Repeated apply should preserve all stored enrolments.');

    $present = fixture('present@example.com');
    $absent = fixture('absent@example.com');
    $outside = fixture('outside@example.com', 'OTHER');
    importJson(csvFixture([$present, $absent, $outside], $files));
    $snapshotFile = csvFixture([$present], $files);
    importJson($snapshotFile);

    $storedQuery = "SELECT status, source_updated_at FROM enrolments WHERE email = 'absent@example.com'";
    $stored = $database->query($storedQuery)->fetch(PDO::FETCH_ASSOC);
    check($stored['status'] === 'active', 'Ordinary import changed an absent enrolment.');

    $scope = '--snapshot-course=SCOPE';
    $preview = importJson($snapshotFile, $scope, '--dry-run')['snapshot'];
    check($preview['count'] === 1 && $preview['enrolments'] === [
        ['email' => 'absent@example.com', 'course_code' => 'SCOPE'],
    ], 'Snapshot did not identify exactly one absent enrolment.');
    [$code, $stdout] = cli('import', '--file', $snapshotFile, $scope);
    check($code !== 0 && $stdout === '', 'Snapshot applied without preview confirmation.');

    $database->exec("UPDATE enrolments SET first_name = 'Changed' WHERE email = 'absent@example.com'");
    [$code, $stdout] = cli('import', '--file', $snapshotFile, $scope, '--preview-token=' . $preview['preview_token']);
    check($code !== 0 && $stdout === '', 'A stale snapshot token was accepted.');
    $database->exec("UPDATE enrolments SET first_name = 'Test' WHERE email = 'absent@example.com'");
    check($database->query($storedQuery)->fetch(PDO::FETCH_ASSOC) === $stored, 'Rejected snapshot changed target data.');

    $invalid = csvFixture([fixture('invalid email')], $files);
    $blocked = importJson($invalid, $scope, '--dry-run')['snapshot'];
    check($blocked['blocked'] && $blocked['preview_token'] === null, 'Invalid snapshot was allowed.');
    $emptySnapshot = importJson(csvFixture([], $files), $scope, '--dry-run')['snapshot'];
    check($emptySnapshot['blocked'], 'An empty snapshot was allowed.');
    $outsideSnapshot = importJson(csvFixture([$outside], $files), $scope, '--dry-run')['snapshot'];
    check($outsideSnapshot['blocked'], 'Snapshot accepted rows from another course.');

    $preview = importJson($snapshotFile, $scope, '--dry-run')['snapshot'];
    $applied = importJson($snapshotFile, $scope, '--preview-token=' . $preview['preview_token'])['snapshot'];
    check($applied['count'] === 1, 'Snapshot did not report its suspension.');
    $suspended = $database->query($storedQuery)->fetch(PDO::FETCH_ASSOC);
    check($suspended === array_replace($stored, ['status' => 'suspended']), 'Snapshot changed the wrong fields.');
    check($database->query("SELECT status FROM enrolments WHERE email = 'outside@example.com'")->fetchColumn() === 'active', 'Snapshot touched an enrolment outside its scope.');
    check(importJson($snapshotFile, $scope, '--dry-run')['snapshot']['count'] === 0, 'Repeated snapshot would suspend the same row again.');
    $restored = importJson(csvFixture([$absent], $files))['rows'][0];
    check($restored['action'] === 'update' && $database->query($storedQuery)->fetch(PDO::FETCH_ASSOC) === $stored, 'Identical active source data should restore a snapshot suspension.');

    $old = csvFixture([fixture('race@example.com', 'RACE', '2026-02-01T08:00')], $files);
    $new = csvFixture([fixture('race@example.com', 'RACE', '2026-02-02T08:00')], $files);
    $database->query('SELECT pg_advisory_lock(37821655, 1)')->closeCursor();
    $oldProcess = startCli('import', '--file', $old);
    $newProcess = startCli('import', '--file', $new);
    try {
        $waiting = 0;
        $deadline = microtime(true) + 5;
        while ($waiting < 2 && microtime(true) < $deadline) {
            $waiting = (int) $database->query(
                'SELECT count(*) FROM pg_locks WHERE classid = 37821655 AND objid = 1 AND NOT granted',
            )->fetchColumn();
            usleep(20000);
        }
    } finally {
        $database->query('SELECT pg_advisory_unlock(37821655, 1)')->closeCursor();
    }
    [$oldResult, , $oldError] = finishCli($oldProcess);
    [$newResult, , $newError] = finishCli($newProcess);
    check($waiting === 2 && $oldResult === 0 && $newResult === 0, 'Concurrent writes were not serialized: ' . $oldError . $newError);
    check($database->query(
        "SELECT to_char(source_updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS') FROM enrolments WHERE email = 'race@example.com'",
    )->fetchColumn() === '2026-02-01 19:00:00', 'The concurrent import lost the newest row.');

    $database->exec(<<<'SQL'
        CREATE FUNCTION fail_import_test() RETURNS trigger AS $$
        BEGIN
            IF NEW.email = 'fail501@example.com' THEN
                RAISE EXCEPTION 'Test failure in second batch';
            END IF;
            RETURN NEW;
        END
        $$ LANGUAGE plpgsql;
        CREATE TRIGGER fail_import_test BEFORE INSERT ON enrolments
        FOR EACH ROW EXECUTE FUNCTION fail_import_test();
        SQL);
    $toFail = [];
    for ($line = 1; $line <= 501; $line++) {
        $toFail[] = fixture("fail{$line}@example.com", 'ROLLBACK');
    }
    [$code, $stdout, $stderr] = cli('import', '--file', csvFixture($toFail, $files), '--format=json');
    check($code !== 0 && $stdout === '' && $stderr !== '', 'Batch failure reported a successful apply.');
    check((int) $database->query("SELECT count(*) FROM enrolments WHERE course_code = 'ROLLBACK'")->fetchColumn() === 0, 'First batch survived a failure in the second batch.');
    echo "Apply, repeat, snapshot confirmation, reactivation, concurrent writers, and rollback verified.\n";
} finally {
    foreach ($files as $file) {
        unlink($file);
    }
    putenv($originalOptions === false ? 'PGOPTIONS' : "PGOPTIONS={$originalOptions}");
    $database->exec("DROP SCHEMA {$schema} CASCADE");
}
