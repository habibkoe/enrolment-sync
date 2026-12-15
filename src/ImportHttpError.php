<?php

declare(strict_types=1);

final class ImportHttpError extends RuntimeException
{
    public function __construct(string $message, public readonly int $status)
    {
        parent::__construct($message);
    }
}
