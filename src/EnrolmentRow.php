<?php

declare(strict_types=1);

final class EnrolmentRow
{
    public const FIELDS = [
        'email', 'first_name', 'last_name', 'course_code', 'role',
        'starts_at', 'ends_at', 'status', 'source_updated_at',
    ];
    public const ROLES = ['student', 'teacher', 'assistant'];
    public const STATUSES = ['active', 'suspended'];

    private readonly DateTimeZone $utc;
    private readonly DateTimeZone $auckland;

    public function __construct()
    {
        $this->utc = new DateTimeZone('UTC');
        $this->auckland = new DateTimeZone('Pacific/Auckland');
    }

    /** @return array{row: ?array, reason: string, field: ?string} */
    public function validate(array $row): array
    {
        foreach (self::FIELDS as $field) {
            $row[$field] = preg_replace('/^\s+|\s+$/u', '', $row[$field] ?? '');
            if ($row[$field] === '') {
                return ['row' => null, 'reason' => 'missing_field', 'field' => $field];
            }
        }

        $row['email'] = strtolower($row['email']);
        if (filter_var($row['email'], FILTER_VALIDATE_EMAIL) === false) {
            return ['row' => null, 'reason' => 'invalid_email', 'field' => 'email'];
        }

        if (strlen($row['course_code']) > 255) {
            return ['row' => null, 'reason' => 'missing_field', 'field' => 'course_code'];
        }
        if (!in_array($row['role'], self::ROLES, true)) {
            return ['row' => null, 'reason' => 'missing_field', 'field' => 'role'];
        }
        if (!in_array($row['status'], self::STATUSES, true)) {
            return ['row' => null, 'reason' => 'missing_field', 'field' => 'status'];
        }

        foreach (['starts_at', 'ends_at', 'source_updated_at'] as $field) {
            $row[$field] = $this->toUtc($row[$field]);
            if ($row[$field] === null) {
                return ['row' => null, 'reason' => 'bad_date', 'field' => $field];
            }
        }

        if ($row['ends_at'] < $row['starts_at']) {
            return ['row' => null, 'reason' => 'ends_before_start', 'field' => 'ends_at'];
        }

        foreach (['first_name', 'last_name'] as $field) {
            $row[$field] = preg_replace('/\s+/u', ' ', $row[$field]);
        }

        return ['row' => $row, 'reason' => 'ok', 'field' => null];
    }

    public function repairValues(array $row): array
    {
        $changes = [];
        $email = strtolower(preg_replace('/^\s+|\s+$/u', '', $row['email']));
        $parts = explode('@', $email, 4);
        if (
            count($parts) === 3 && $parts[1] === $parts[2]
            && filter_var($parts[1], FILTER_VALIDATE_DOMAIN, FILTER_FLAG_HOSTNAME) !== false
        ) {
            $changes['email'] = $parts[0] . '@' . $parts[1];
        }
        foreach (['role' => self::ROLES, 'status' => self::STATUSES] as $field => $allowed) {
            $value = preg_replace('/^\s+|\s+$/u', '', $row[$field]);
            $lower = strtolower($value);
            if ($lower !== $value && in_array($lower, $allowed, true)) {
                $changes[$field] = $lower;
            }
        }
        foreach (['starts_at', 'ends_at', 'source_updated_at'] as $field) {
            $value = preg_replace('/^\s+|\s+$/u', '', $row[$field]);
            if (preg_match('/\A\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2}(?:\.\d{1,6})?)?\z/', $value) === 1) {
                $changes[$field] = substr_replace($value, 'T', 10, 1);
            }
        }
        return $changes;
    }

    private function toUtc(string $value): ?string
    {
        if (preg_match('/\A(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,6}))?)?\z/', $value, $parts) !== 1) {
            return null;
        }

        $wallTime = $parts[1] . ':' . ($parts[2] ?? '00') . '.' . str_pad($parts[3] ?? '', 6, '0');
        $naive = DateTimeImmutable::createFromFormat('!Y-m-d\TH:i:s.u', $wallTime, $this->utc);
        if ($naive === false || $naive->format('Y-m-d\TH:i:s.u') !== $wallTime || str_starts_with($wallTime, '0000')) {
            return null;
        }

        $seconds = $naive->getTimestamp();
        $offsets = array_unique(array_column($this->auckland->getTransitions($seconds - 86400, $seconds + 86400), 'offset'));
        $matches = [];
        foreach ($offsets as $offset) {
            $utc = $naive->modify(sprintf('%+d seconds', -$offset));
            if ($utc->setTimezone($this->auckland)->format('Y-m-d\TH:i:s.u') === $wallTime) {
                $matches[] = $utc->format('Y-m-d\TH:i:s.u\Z');
            }
        }

        return count($matches) === 1 ? $matches[0] : null;
    }
}
