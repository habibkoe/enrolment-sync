FROM php:8.4-cli

RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq-dev \
    && docker-php-ext-install pdo_pgsql \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

RUN printf '%s\n' 'memory_limit=128M' 'upload_max_filesize=64M' 'post_max_size=65M' \
    'max_execution_time=120' 'display_errors=Off' > "$PHP_INI_DIR/conf.d/import.ini"

CMD ["php", "-S", "0.0.0.0:8080", "-t", "public", "public/index.php"]
