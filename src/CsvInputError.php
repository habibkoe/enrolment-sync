<?php

declare(strict_types=1);

final class CsvInputError extends RuntimeException
{
    /** @param array<string, int> $arguments */
    public function __construct(
        public readonly string $errorCode,
        string $message,
        public readonly array $arguments = [],
    ) {
        parent::__construct($message);
    }
}
