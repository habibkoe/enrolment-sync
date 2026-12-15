<?php

declare(strict_types=1);

final class SnapshotPlan
{
    public function __construct(
        public readonly string $course,
        public readonly bool $blocked,
        public readonly int $count,
        public readonly ?string $token,
        private readonly mixed $targets,
    ) {
    }

    public static function inspect(PDO $database, PDO $stage, string $course, bool $allowed, HashContext $hash): self
    {
        $targets = tmpfile();
        if ($targets === false) {
            throw new RuntimeException('Cannot create snapshot staging file.');
        }

        if (!$allowed) {
            return new self($course, true, 0, null, $targets);
        }

        $seen = $stage->prepare("SELECT 1 FROM rows WHERE reason = 'ok' AND course = ? AND email = ?");
        $page = $database->prepare(<<<'SQL'
            SELECT * FROM enrolments
            WHERE course_code = ? AND status = 'active' AND email > ?
            ORDER BY email
            LIMIT 500
            SQL);

        $after = '';
        $count = 0;
        do {
            $page->execute([$course, $after]);
            $stored = $page->fetchAll(PDO::FETCH_ASSOC);
            foreach ($stored as $row) {
                $after = $row['email'];
                $seen->execute([$course, $after]);
                if ($seen->fetchColumn() !== false) {
                    continue;
                }

                hash_update($hash, json_encode($row, JSON_THROW_ON_ERROR) . "\n");
                $target = ['email' => $after, 'course_code' => $course];
                PreviewOutput::append($targets, json_encode($target, JSON_THROW_ON_ERROR) . "\n");
                ++$count;
            }
        } while (count($stored) === 500);

        return new self($course, false, $count, hash_final($hash), $targets);
    }

    public function targets(): Generator
    {
        rewind($this->targets);
        while (($line = fgets($this->targets)) !== false) {
            yield json_decode($line, true, flags: JSON_THROW_ON_ERROR);
        }
    }

    public function write($stream, string $format, bool $dryRun): void
    {
        $message = $this->blocked
            ? 'Suspension requires a non-empty CSV containing only valid, non-conflicting rows for the selected course.'
            : null;

        if ($format === 'text') {
            $summary = $message ?? "{$this->count} enrolments " . ($dryRun ? 'to suspend' : 'suspended');
            PreviewOutput::append($stream, "Snapshot {$this->course}: {$summary}\n");
            foreach ($this->targets() as $target) {
                PreviewOutput::append($stream, sprintf("%s\t%s\n", $dryRun ? 'suspend' : 'suspended', $target['email']));
            }
            if ($dryRun && $this->token !== null) {
                PreviewOutput::append($stream, "Preview token: {$this->token}\n");
            }
            return;
        }

        $summary = [
            'course_code' => $this->course,
            'blocked' => $this->blocked,
            'message' => $message,
            'count' => $this->count,
            'preview_token' => $dryRun ? $this->token : null,
        ];
        PreviewOutput::append($stream, substr(json_encode($summary, JSON_THROW_ON_ERROR), 0, -1) . ',"enrolments":[');
        $separator = '';
        foreach ($this->targets() as $target) {
            PreviewOutput::append($stream, $separator . json_encode($target, JSON_THROW_ON_ERROR));
            $separator = ',';
        }
        PreviewOutput::append($stream, ']}');
    }
}
