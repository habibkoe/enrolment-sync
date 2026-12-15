<?php

declare(strict_types=1);

final class PreviewOutput
{
    public static function write($stream, iterable $rows, string $format, ?callable $snapshot = null): void
    {
        if ($format === 'text') {
            foreach ($rows as $row) {
                self::append($stream, sprintf("%d\t%s\t%s\n", $row['line'], $row['action'], $row['reason']));
            }
            if ($snapshot !== null) {
                $snapshot($stream);
            }

            return;
        }

        self::append($stream, '{"rows":[');
        $separator = '';
        foreach ($rows as $row) {
            self::append($stream, $separator . json_encode($row, JSON_THROW_ON_ERROR));
            $separator = ',';
        }
        self::append($stream, ']');
        if ($snapshot !== null) {
            self::append($stream, ',"snapshot":');
            $snapshot($stream);
        }
        self::append($stream, "}\n");
    }

    public static function append($stream, string $chunk): void
    {
        if (@fwrite($stream, $chunk) !== strlen($chunk)) {
            throw new RuntimeException('Could not write the temporary import output.');
        }
    }
}
