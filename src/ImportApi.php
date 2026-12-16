<?php

declare(strict_types=1);

require_once __DIR__ . '/ImportReport.php';

final class ImportApi
{
    private const MAX_UPLOAD = 64 * 1024 * 1024;
    private const TTL = 86400;

    public function handle(string $path, string $method): void
    {
        if ($path === '/api/imports' && $method === 'POST') {
            $this->requireLocalRequest();
            $this->upload();
            return;
        }
        if (preg_match('~\A/api/imports/([a-f0-9]{32})(/apply|/repair|/rejects)?\z~', $path, $parts) !== 1) {
            self::respondError('endpoint_not_found', 'Endpoint not found.', 404);
            return;
        }

        $id = $parts[1];
        $action = $parts[2] ?? '';
        $directory = $this->root() . '/' . $id;
        $source = $directory . '/source.csv';
        if (!is_file($source) || filemtime($source) < time() - self::TTL) {
            self::respondError('upload_expired', 'This upload has expired. Choose the CSV again.', 404);
            return;
        }
        $job = json_decode(file_get_contents($directory . '/job.json'), true, flags: JSON_THROW_ON_ERROR);

        $mutating = $action === '/apply' || $action === '/repair';
        $allowed = $mutating ? 'POST' : 'GET';
        if ($method !== $allowed) {
            header('Allow: ' . $allowed);
            self::respondError('method_not_allowed', 'Method not allowed.', 405);
            return;
        }
        if ($mutating) {
            $this->requireLocalRequest();
        }
        $lock = fopen($directory . '/apply.lock', 'c');
        if ($lock === false || !flock($lock, ($mutating ? LOCK_EX : LOCK_SH) | LOCK_NB)) {
            if (is_resource($lock)) {
                fclose($lock);
            }
            throw new ImportHttpError('apply_running', 'An operation is already running for this upload.', 409);
        }
        try {
            match ($action) {
                '/apply' => $this->apply($id, $directory, $job),
                '/repair' => $this->repair($id, $directory, $job),
                '/rejects' => $this->download($directory),
                default => self::respond($this->report($id, $directory, $job)),
            };
        } finally {
            fclose($lock);
        }
    }

    private function requireLocalRequest(): void
    {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
        $expectedOrigin = 'http://' . ($_SERVER['HTTP_HOST'] ?? '');
        if (
            ($_SERVER['HTTP_X_IMPORT_REQUEST'] ?? '') !== '1'
            || ($origin !== null && $origin !== $expectedOrigin)
            || ($_SERVER['HTTP_SEC_FETCH_SITE'] ?? '') === 'cross-site'
        ) {
            throw new ImportHttpError('invalid_origin', 'This action must come from the Enrolment Sync page.', 403);
        }
    }

    private function upload(): void
    {
        $upload = $_FILES['file'] ?? null;
        if (
            (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > self::MAX_UPLOAD + 1048576
            || in_array($upload['error'] ?? null, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)
            || (is_int($upload['size'] ?? null) && $upload['size'] > self::MAX_UPLOAD)
        ) {
            throw new ImportHttpError('file_too_large', 'The CSV is too large. Choose a file up to 64 MiB.', 413);
        }
        if (($upload['error'] ?? null) === UPLOAD_ERR_PARTIAL) {
            throw new ImportHttpError('upload_partial', 'The upload was interrupted. Try the same CSV again.', 400);
        }
        if (in_array($upload['error'] ?? null, [UPLOAD_ERR_NO_TMP_DIR, UPLOAD_ERR_CANT_WRITE], true)) {
            throw new ImportHttpError('upload_storage', 'Upload storage is unavailable. Try again after checking the server.', 503);
        }
        if (
            !is_array($upload) || ($upload['error'] ?? null) !== UPLOAD_ERR_OK
            || !is_string($upload['name'] ?? null) || !is_string($upload['tmp_name'] ?? null)
            || !str_ends_with(strtolower($upload['name']), '.csv')
        ) {
            throw new ImportHttpError('upload_unreadable', 'Choose one readable .csv file.', 400);
        }

        $course = $_POST['snapshot_course'] ?? '';
        if (!is_string($course) || strlen($course) > 255 || preg_match('//u', $course) !== 1) {
            throw new ImportHttpError('snapshot_course', 'Enter a valid snapshot course code.', 400);
        }
        $course = trim($course);
        $name = basename(str_replace('\\', '/', $upload['name']));
        $name = strlen($name) <= 255 && preg_match('//u', $name) === 1 ? $name : 'enrolments.csv';
        $job = ['file' => $name, 'course' => $course === '' ? null : $course];

        $root = $this->root();
        $this->expire($root);
        $id = bin2hex(random_bytes(16));
        $directory = $root . '/' . $id;
        if (!mkdir($directory, 0700)) {
            throw new RuntimeException('Could not prepare an upload directory.');
        }
        try {
            if (!move_uploaded_file($upload['tmp_name'], $directory . '/source.csv')) {
                throw new ImportHttpError('upload_interrupted', 'The upload was interrupted. Choose the file again.', 400);
            }
            if (file_put_contents($directory . '/job.json', json_encode($job, JSON_THROW_ON_ERROR)) === false) {
                throw new RuntimeException('Could not store the upload description.');
            }
            (new ImportReport($directory . '/preview.sqlite'))->capture(
                Database::connect(),
                $directory . '/source.csv',
                true,
                $job['course'],
                null,
            );
            self::respond($this->report($id, $directory, $job), 201);
        } catch (Throwable $error) {
            $this->remove($directory);
            throw $error;
        }
    }

    private function apply(string $id, string $directory, array $job): void
    {
        $input = json_decode(file_get_contents('php://input', length: 2048), true);
        $token = $this->requestedToken($input);
        $preview = new ImportReport($directory . '/preview.sqlite');
        $result = new ImportReport($directory . '/result.sqlite');
        if ($result->summary() !== null) {
            self::respond($this->report($id, $directory, $job));
            return;
        }
        $summary = $this->confirmedPreview($preview, $token);
        try {
            $result->capture(
                Database::connect(), $directory . '/source.csv', false, $job['course'],
                $summary['fingerprint'] ?? $summary['token'], preview: $preview,
            );
        } catch (PreviewChanged) {
            $this->refreshChangedPreview($preview, $directory, $job);
        }
        self::respond($this->report($id, $directory, $job));
    }

    private function requestedToken(mixed $input): string
    {
        $token = $input['token'] ?? null;
        if (!is_string($token) || preg_match('/\A[a-f0-9]{64}\z/', $token) !== 1) {
            throw new ImportHttpError('preview_required', 'Review the preview before applying this import.', 400);
        }
        return $token;
    }

    private function confirmedPreview(ImportReport $preview, string $token): array
    {
        $summary = $preview->summary();
        if (($summary['token'] ?? null) !== $token) {
            throw new ImportHttpError('preview_changed', 'The preview has changed. Review the latest results.', 409);
        }
        return $summary;
    }

    private function refreshChangedPreview(ImportReport $preview, string $directory, array $job): never
    {
        $preview->capture(Database::connect(), $directory . '/source.csv', true, $job['course'], null);
        throw new ImportHttpError('stored_data_changed', 'Stored data changed. Review the updated preview before continuing.', 409);
    }

    private function repair(string $id, string $directory, array $job): void
    {
        $input = json_decode(file_get_contents('php://input', length: 200000), true);
        $token = $this->requestedToken($input);
        $mode = $input['mode'] ?? null;
        $line = $input['line'] ?? null;
        $field = $input['field'] ?? null;
        $value = $input['value'] ?? null;
        if (
            !in_array($mode, ['fix', 'all', 'edit', 'undo', 'choose_role'], true)
            || (in_array($mode, ['fix', 'edit', 'choose_role'], true) && (!is_int($line) || $line < 1))
            || ($mode === 'edit' && (
                !in_array($field, EnrolmentRow::FIELDS, true) || !is_string($value) || strlen($value) > 16384
                || str_contains($value, "\0")
            ))
        ) {
            throw new ImportHttpError('repair_invalid', 'Choose a valid row and correction.', 400);
        }
        $preview = new ImportReport($directory . '/preview.sqlite');
        $result = $directory . '/result.sqlite';
        if (is_file($result) && (new ImportReport($result))->summary() !== null) {
            throw new ImportHttpError('repair_applied', 'This import has already been applied.', 409);
        }
        $this->confirmedPreview($preview, $token);
        try {
            $count = $preview->capture(
                Database::connect(), $directory . '/source.csv', true, $job['course'], null,
                compact('mode', 'line', 'field', 'value'),
            );
        } catch (PreviewChanged) {
            $this->refreshChangedPreview($preview, $directory, $job);
        }
        $event = ['mode' => $mode, 'count' => $count];
        if ($mode === 'choose_role') {
            $event['line'] = $line;
        }
        if ($mode === 'edit' && ($reason = $preview->rowReason($line)) !== null) {
            $event['reason'] = $reason;
        }
        self::respond(['repair_event' => $event] + $this->report($id, $directory, $job));
    }

    private function report(string $id, string $directory, array $job): array
    {
        $report = is_file($directory . '/result.sqlite') ? new ImportReport($directory . '/result.sqlite') : null;
        $summary = $report?->summary();
        $applied = $summary !== null;
        if (!$applied) {
            $report = new ImportReport($directory . '/preview.sqlite');
            $summary = $report->summary();
        }
        if ($summary === null) {
            throw new ImportHttpError('report_pending', 'The report is still being prepared.', 409);
        }
        unset($summary['fingerprint']);

        $page = filter_input(INPUT_GET, 'page', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 1000000]]) ?: 1;
        $action = $_GET['action'] ?? null;
        $reason = $_GET['reason'] ?? null;
        $related = filter_input(INPUT_GET, 'related', FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        $filter = match (true) {
            ($_GET['view'] ?? '') === 'suspensions' => 'suspensions',
            ($_GET['view'] ?? '') === 'fixed' => 'fixed',
            is_int($related) => 'related',
            is_string($reason) => 'reason',
            is_string($action) => 'action',
            default => '',
        };
        $value = match ($filter) {
            'reason' => $reason,
            'action' => $action,
            'related' => (string) $related,
            default => '',
        };
        $response = [
            'id' => $id,
            'file' => $job['file'],
            'applied' => $applied,
            'summary' => $summary,
        ] + $report->page($page, $filter, $value);

        if (!$applied && $filter === '' && ($_GET['grouped'] ?? null) === '1') {
            $actions = $summary['actions'];
            $ready = $actions['create'] + $actions['update'] + $actions['unchanged'];
            if ($ready > 0 && $ready < $summary['total']) {
                foreach (['review', 'ready'] as $group) {
                    $groupPage = filter_input(INPUT_GET, $group . '_page', FILTER_VALIDATE_INT, [
                        'options' => ['min_range' => 1, 'max_range' => 1000000],
                    ]) ?: 1;
                    $response['groups'][$group] = $report->page($groupPage, $group, '');
                }
            }
        }

        return $response;
    }

    private function download(string $directory): void
    {
        $path = $directory . '/result.sqlite';
        if (!is_file($path) || ($report = new ImportReport($path))->summary() === null) {
            throw new ImportHttpError('rejects_before_apply', 'Apply the import before downloading rejected rows.', 409);
        }
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="rejects.csv"');
        $stream = fopen('php://output', 'wb');
        try {
            $report->rejects($directory . '/source.csv', $stream, new ImportReport($directory . '/preview.sqlite'));
        } finally {
            fclose($stream);
        }
    }

    private function root(): string
    {
        $root = getenv('IMPORT_TEMP_DIR') ?: sys_get_temp_dir() . '/enrolment-sync-imports';
        if (!is_dir($root) && !@mkdir($root, 0700) && !is_dir($root)) {
            throw new RuntimeException('Could not open temporary import storage.');
        }
        return $root;
    }

    private function expire(string $root): void
    {
        foreach (new DirectoryIterator($root) as $entry) {
            if ($entry->isDir() && !$entry->isLink() && preg_match('/\A[a-f0-9]{32}\z/', $entry->getFilename()) === 1) {
                $source = $entry->getPathname() . '/source.csv';
                if (is_file($source) && filemtime($source) < time() - self::TTL) {
                    $this->expireJob($entry->getPathname());
                }
            }
        }
    }

    private function expireJob(string $directory): void
    {
        $lock = @fopen($directory . '/apply.lock', 'c');
        if ($lock === false) {
            return;
        }

        $remove = flock($lock, LOCK_EX | LOCK_NB);
        try {
            if ($remove) {
                $this->remove($directory, true);
            }
        } finally {
            fclose($lock);
        }
        if ($remove) {
            @unlink($directory . '/apply.lock');
            @rmdir($directory);
        }
    }

    private function remove(string $directory, bool $keepLock = false): void
    {
        $files = ['source.csv', 'job.json', 'preview.sqlite', 'preview.sqlite-journal', 'result.sqlite', 'result.sqlite-journal'];
        if (!$keepLock) {
            $files[] = 'apply.lock';
        }
        foreach ($files as $file) {
            if (is_file($directory . '/' . $file)) {
                @unlink($directory . '/' . $file);
            }
        }
        if (!$keepLock) {
            @rmdir($directory);
        }
    }

    public static function respondError(string $code, string $message, int $status, array $arguments = []): void
    {
        self::respond(['error' => $message, 'error_code' => $code, 'error_args' => (object) $arguments], $status);
    }

    public static function respond(array $data, int $status = 200): void
    {
        http_response_code($status);
        echo json_encode($data, JSON_THROW_ON_ERROR);
    }
}
