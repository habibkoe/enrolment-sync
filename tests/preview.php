<?php

declare(strict_types=1);

require_once __DIR__ . '/../src/ImportPreview.php';
require_once __DIR__ . '/../src/PreviewOutput.php';

function same(mixed $actual, mixed $expected, string $label): void
{
    if ($actual !== $expected) {
        throw new RuntimeException($label . ': expected ' . json_encode($expected) . ', got ' . json_encode($actual));
    }
}

function withCsv(callable $write, callable $check): void
{
    $path = tempnam(sys_get_temp_dir(), 'enrolment-test-');
    if ($path === false) {
        throw new RuntimeException('Could not create the CSV fixture.');
    }

    try {
        $file = fopen($path, 'wb');
        try {
            $write($file);
        } finally {
            fclose($file);
        }
        $check($path);
    } finally {
        unlink($path);
    }
}

function fixtureRow(string $email, array $changes = []): array
{
    return array_replace([
        'email' => $email,
        'first_name' => ' Jane   Ann ',
        'last_name' => "O'Brien",
        'course_code' => 'MAT101',
        'role' => 'student',
        'starts_at' => '2026-03-01T09:00:00.1234',
        'ends_at' => '2026-04-20T12:00:00',
        'status' => 'active',
        'source_updated_at' => '2026-02-01T08:00:00',
    ], $changes);
}

function writeRow($file, array $row): void
{
    fputcsv($file, $row, ',', '"', '');
}

$started = hrtime(true);
$preview = new ImportPreview();

if (($argv[1] ?? '') === '--large') {
    withCsv(
        static function ($file): void {
            writeRow($file, EnrolmentRow::FIELDS);
            for ($row = 1; $row <= 200000; $row++) {
                writeRow($file, fixtureRow("person{$row}@example.com"));
            }
        },
        static function (string $path) use ($preview): void {
            $output = tmpfile();
            try {
                PreviewOutput::write($output, $preview->build($path), 'json');
                rewind($output);
                same(fread($output, 9), '{"rows":[', 'JSON opening');
                for ($count = 1; $count <= 200000; $count++) {
                    same(
                        stream_get_line($output, 80, '}'),
                        ($count === 1 ? '' : ',') . '{"line":' . $count . ',"action":"create","reason":"ok"',
                        "JSON data row {$count}",
                    );
                }
                same(stream_get_contents($output), "]}\n", 'JSON closing after exactly 200,000 rows');
            } finally {
                fclose($output);
            }
        },
    );
    printf("200,000 JSON rows verified. PHP peak: %.2f MiB. Time: %.2fs.\n", memory_get_peak_usage(true) / 1048576, (hrtime(true) - $started) / 1e9);
    exit;
}

$sample = iterator_to_array($preview->build(__DIR__ . '/../sample/enrolments_sample.csv'));
same(count($sample), 36, 'sample row count');
same(array_count_values(array_column($sample, 'action')), ['create' => 32, 'skip' => 2, 'conflict' => 2], 'sample actions');
same($sample[4], ['line' => 5, 'action' => 'skip', 'reason' => 'invalid_email'], 'invalid sample email');
same($sample[9]['reason'], 'missing_field', 'blank sample name');
same($sample[14]['reason'], 'role_conflict_in_file', 'first conflicting row');
same($sample[15]['reason'], 'role_conflict_in_file', 'second conflicting row');

withCsv(
    static function ($file): void {
        fwrite($file, "\xEF\xBB\xBF");
        writeRow($file, [...EnrolmentRow::FIELDS, 'notes']);
        $first = fixtureRow(' First@example.com ');
        writeRow($file, [...$first, "A quote \" and comma,\ninside one field"]);
        writeRow($file, [...fixtureRow('first@example.com', ['source_updated_at' => '2026-02-03T08:00']), '']);
        writeRow($file, [...fixtureRow('first@example.com', ['source_updated_at' => '2026-01-03T08:00']), '']);
        writeRow($file, [...fixtureRow('first@example.com', ['role' => 'teacher', 'last_name' => '']), '']);
        writeRow($file, [...fixtureRow('invalid-role@example.com', ['role' => 'visitor']), '']);
        writeRow($file, [...fixtureRow('fall@example.com', ['starts_at' => '2026-04-05T02:30:00']), '']);
        writeRow($file, [...fixtureRow('spring@example.com', ['starts_at' => '2026-09-27T02:30:00']), '']);
        writeRow($file, [...fixtureRow('reversed@example.com', ['ends_at' => '2026-01-01T09:00']), '']);
        writeRow($file, [...fixtureRow('cross@example.com'), '']);
        writeRow($file, [...fixtureRow('CROSS@example.com'), '']);
        writeRow($file, [...fixtureRow('cross@example.com', ['role' => 'teacher']), '']);
    },
    static function (string $path) use ($preview): void {
        same(
            array_column(iterator_to_array($preview->build($path)), 'reason'),
            [
                'ok', 'duplicate_in_file', 'stale_source', 'missing_field', 'missing_field',
                'bad_date', 'bad_date', 'ends_before_start',
                'role_conflict_in_file', 'role_conflict_in_file', 'role_conflict_in_file',
            ],
            'validation and duplicate precedence',
        );
    },
);

$valid = (new EnrolmentRow())->validate(fixtureRow(' USER@example.com '))['row'];
same($valid['email'], 'user@example.com', 'normalized email');
same($valid['first_name'], 'Jane Ann', 'normalized name');
same($valid['starts_at'], '2026-02-28T20:00:00.123400Z', 'Auckland daylight time');
same($valid['ends_at'], '2026-04-20T00:00:00.000000Z', 'Auckland standard time');

withCsv(
    static function ($file): void {
        writeRow($file, EnrolmentRow::FIELDS);
        fwrite($file, "\"unterminated");
    },
    static function (string $path) use ($preview): void {
        try {
            $preview->build($path);
        } catch (RuntimeException $error) {
            same($error->getMessage(), 'Incomplete CSV at record 2.', 'unclosed CSV quote');
            return;
        }
        throw new RuntimeException('Malformed CSV was accepted.');
    },
);

echo "Sample, input rules, Auckland timestamps, and malformed CSV checks passed.\n";
