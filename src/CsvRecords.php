<?php

declare(strict_types=1);

require_once __DIR__ . '/CsvInputError.php';

final class CsvRecords
{
    private const MAX_RECORD_BYTES = 262144;
    private const RECORD_PATTERN = '/\A(?:"(?:[^"]++|"")*+"|[^",\r\n]*+)'
        . '(?:,(?:"(?:[^"]++|"")*+"|[^",\r\n]*+))*+\z/';

    public function read(string $path): Generator
    {
        if (!is_file($path) || ($file = @fopen($path, 'rb')) === false) {
            throw new CsvInputError('csv_unreadable', 'Cannot read the CSV file.');
        }

        try {
            $record = '';
            $quoteCount = 0;
            $number = 0;
            while (($line = fgets($file, self::MAX_RECORD_BYTES + 1)) !== false) {
                if ($number === 0 && $record === '' && str_starts_with($line, "\xEF\xBB\xBF")) {
                    $line = substr($line, 3);
                }

                $record .= $line;
                if (strlen($record) >= self::MAX_RECORD_BYTES) {
                    throw new CsvInputError('csv_record_large', 'CSV record ' . ($number + 1) . ' exceeds the size limit.', ['record' => $number + 1]);
                }

                $quoteCount += substr_count($line, '"');
                if ($quoteCount % 2 !== 0) {
                    continue;
                }

                $record = rtrim($record, "\r\n");
                if (
                    str_contains($record, "\0")
                    || preg_match('//u', $record) !== 1
                    || preg_match(self::RECORD_PATTERN, $record) !== 1
                ) {
                    throw new CsvInputError('csv_malformed', 'Malformed CSV at record ' . ($number + 1) . '.', ['record' => $number + 1]);
                }

                yield $number++ => str_getcsv($record, ',', '"', '');
                $record = '';
                $quoteCount = 0;
            }

            if (!feof($file) || $record !== '' || $quoteCount !== 0) {
                throw new CsvInputError('csv_incomplete', 'Incomplete CSV at record ' . ($number + 1) . '.', ['record' => $number + 1]);
            }
        } finally {
            fclose($file);
        }
    }
}
